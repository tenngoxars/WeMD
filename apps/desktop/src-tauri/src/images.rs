// 工作区本地图片：wemd-file 自定义协议预览与 file_read_image 读取命令，对齐 Electron 的 localFileProtocol 与 imageHandlers
use crate::{files, workspace};
use serde_json::{json, Value};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use tauri::http::{header, Response, StatusCode};
use tauri::State;

pub const LOCAL_FILE_SCHEME: &str = "wemd-file";
const MAX_IMAGE_SIZE_BYTES: u64 = 20 * 1024 * 1024;

pub fn image_mime(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?;
    match ext.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        "svg" => Some("image/svg+xml"),
        "avif" => Some("image/avif"),
        _ => None,
    }
}

fn percent_decode(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            if index + 2 >= bytes.len() {
                return None;
            }
            let hi = (bytes[index + 1] as char).to_digit(16)?;
            let lo = (bytes[index + 2] as char).to_digit(16)?;
            out.push(((hi << 4) | lo) as u8);
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = Vec::with_capacity(data.len().div_ceil(3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = chunk.get(1).copied().unwrap_or(0) as u32;
        let b2 = chunk.get(2).copied().unwrap_or(0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize]);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize]);
        out.push(if chunk.len() > 1 {
            TABLE[((triple >> 6) & 0x3f) as usize]
        } else {
            b'='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(triple & 0x3f) as usize]
        } else {
            b'='
        });
    }
    String::from_utf8(out).unwrap()
}

fn http_response(status: StatusCode, content_type: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(body)
        .unwrap()
}

/// 解析协议请求路径并执行扩展名白名单与工作区边界校验
pub fn resolve_protocol_path(
    workspace_root: Option<&Path>,
    raw_uri_path: &str,
) -> Result<(PathBuf, &'static str), (StatusCode, &'static str)> {
    let encoded = raw_uri_path.trim_start_matches('/');
    if encoded.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "缺少文件路径"));
    }
    let Some(decoded) = percent_decode(encoded) else {
        return Err((StatusCode::BAD_REQUEST, "路径解码失败"));
    };
    let path = PathBuf::from(decoded);
    let Some(mime) = image_mime(&path) else {
        return Err((StatusCode::FORBIDDEN, "不支持的文件类型"));
    };
    let Some(root) = workspace_root else {
        return Err((StatusCode::FORBIDDEN, "路径越权"));
    };
    if !workspace::is_inside(root, &path) {
        return Err((StatusCode::FORBIDDEN, "路径越权"));
    }
    Ok((path, mime))
}

pub fn serve_protocol_request(
    workspace_root: Option<&Path>,
    raw_uri_path: &str,
) -> Response<Vec<u8>> {
    let (path, mime) = match resolve_protocol_path(workspace_root, raw_uri_path) {
        Ok(resolved) => resolved,
        Err((status, message)) => {
            return http_response(
                status,
                "text/plain; charset=utf-8",
                message.as_bytes().to_vec(),
            );
        }
    };

    let Ok(meta) = fs::metadata(&path) else {
        return http_response(
            StatusCode::NOT_FOUND,
            "text/plain; charset=utf-8",
            b"Not Found".to_vec(),
        );
    };
    if !meta.is_file() {
        return http_response(
            StatusCode::NOT_FOUND,
            "text/plain; charset=utf-8",
            b"Not Found".to_vec(),
        );
    }

    match fs::read(&path) {
        Ok(bytes) => http_response(StatusCode::OK, mime, bytes),
        Err(e) if e.kind() == ErrorKind::NotFound => http_response(
            StatusCode::NOT_FOUND,
            "text/plain; charset=utf-8",
            b"Not Found".to_vec(),
        ),
        Err(e) if e.kind() == ErrorKind::PermissionDenied => http_response(
            StatusCode::FORBIDDEN,
            "text/plain; charset=utf-8",
            b"Forbidden".to_vec(),
        ),
        Err(_) => http_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "text/plain; charset=utf-8",
            b"Read failed".to_vec(),
        ),
    }
}

fn read_image_with_limit(workspace_root: Option<&Path>, file_path: &str, max_bytes: u64) -> Value {
    if file_path.is_empty() {
        return files::fail("非法路径");
    }
    let Some(root) = workspace_root else {
        return files::fail("非法路径");
    };
    let path = Path::new(file_path);
    if !workspace::is_inside(root, path) {
        return files::fail("非法路径");
    }
    let Some(mime) = image_mime(path) else {
        return files::fail("不支持的图片格式");
    };
    let Ok(meta) = fs::metadata(path) else {
        return files::fail("File not found");
    };
    if !meta.is_file() {
        return files::fail("File not found");
    }
    if meta.len() > max_bytes {
        return files::fail("图片大小超过 20MB 限制");
    }
    match fs::read(path) {
        Ok(bytes) => json!({
            "success": true,
            "data": base64_encode(&bytes),
            "mime": mime,
        }),
        Err(e) => files::fail(e),
    }
}

#[tauri::command]
pub async fn file_read_image(
    file_path: String,
    state: State<'_, files::Workspace>,
) -> Result<Value, ()> {
    let root = state.get();
    Ok(read_image_with_limit(
        root.as_deref(),
        &file_path,
        MAX_IMAGE_SIZE_BYTES,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::files::tests::{error, temp_root};

    fn percent_encode(input: &str) -> String {
        let mut out = String::new();
        for byte in input.as_bytes() {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
                out.push(*byte as char);
            } else {
                out.push_str(&format!("%{byte:02X}"));
            }
        }
        out
    }

    #[test]
    fn encodes_rfc4648_base64() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"hello"), "aGVsbG8=");
        assert_eq!(base64_encode(&[0, 1, 2, 255]), "AAEC/w==");
    }

    #[test]
    fn resolves_and_serves_workspace_images_only() {
        let root = temp_root("images-protocol");
        let svg_path = root.join("sub").join("中文 图.SVG");
        fs::write(&svg_path, "<svg></svg>").unwrap();

        let uri_path = format!("/{}", percent_encode(&svg_path.to_string_lossy()));
        let response = serve_protocol_request(Some(&root), &uri_path);
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers().get(header::CONTENT_TYPE).unwrap(),
            "image/svg+xml"
        );
        assert_eq!(response.body().as_slice(), b"<svg></svg>");

        // 拒绝非图片扩展名
        let secret_md = root.join("note.md");
        fs::write(&secret_md, "# hi").unwrap();
        let md_uri = format!("/{}", percent_encode(&secret_md.to_string_lossy()));
        assert_eq!(
            serve_protocol_request(Some(&root), &md_uri).status(),
            StatusCode::FORBIDDEN
        );

        // 拒绝目录穿越越出工作区
        let escape = root.join("..").join("outside.png");
        let escape_uri = format!("/{}", percent_encode(&escape.to_string_lossy()));
        assert_eq!(
            serve_protocol_request(Some(&root), &escape_uri).status(),
            StatusCode::FORBIDDEN
        );

        // 未选择工作区、非法编码、缺失文件
        assert_eq!(
            serve_protocol_request(None, &uri_path).status(),
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            serve_protocol_request(Some(&root), "/").status(),
            StatusCode::BAD_REQUEST
        );
        assert_eq!(
            serve_protocol_request(Some(&root), "/%ZZ").status(),
            StatusCode::BAD_REQUEST
        );
        let missing = format!(
            "/{}",
            percent_encode(&root.join("missing.png").to_string_lossy())
        );
        assert_eq!(
            serve_protocol_request(Some(&root), &missing).status(),
            StatusCode::NOT_FOUND
        );
        let dir_as_png = root.join("folder.png");
        fs::create_dir_all(&dir_as_png).unwrap();
        let dir_uri = format!("/{}", percent_encode(&dir_as_png.to_string_lossy()));
        assert_eq!(
            serve_protocol_request(Some(&root), &dir_uri).status(),
            StatusCode::NOT_FOUND
        );

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn reads_image_as_base64_with_security_and_size_checks() {
        let root = temp_root("read-image");
        let png = root.join("sub").join("pic.png");
        fs::write(&png, [137u8, 80, 78, 71]).unwrap();

        let ok = read_image_with_limit(Some(&root), &png.to_string_lossy(), MAX_IMAGE_SIZE_BYTES);
        assert_eq!(ok["success"], json!(true));
        assert_eq!(ok["mime"], json!("image/png"));
        assert_eq!(ok["data"], json!(base64_encode(&[137, 80, 78, 71])));

        // 超出体积上限
        let too_large = read_image_with_limit(Some(&root), &png.to_string_lossy(), 3);
        assert_eq!(error(&too_large), "图片大小超过 20MB 限制");

        // 不支持的扩展名
        let txt = root.join("a.txt");
        fs::write(&txt, "hi").unwrap();
        assert_eq!(
            error(&read_image_with_limit(
                Some(&root),
                &txt.to_string_lossy(),
                MAX_IMAGE_SIZE_BYTES
            )),
            "不支持的图片格式"
        );

        // 越权路径与空路径
        let outside = root.join("..").join("evil.png");
        assert_eq!(
            error(&read_image_with_limit(
                Some(&root),
                &outside.to_string_lossy(),
                MAX_IMAGE_SIZE_BYTES
            )),
            "非法路径"
        );
        assert_eq!(
            error(&read_image_with_limit(
                Some(&root),
                "",
                MAX_IMAGE_SIZE_BYTES
            )),
            "非法路径"
        );
        assert_eq!(
            error(&read_image_with_limit(
                None,
                &png.to_string_lossy(),
                MAX_IMAGE_SIZE_BYTES
            )),
            "非法路径"
        );

        // 文件不存在
        assert_eq!(
            error(&read_image_with_limit(
                Some(&root),
                &root.join("none.webp").to_string_lossy(),
                MAX_IMAGE_SIZE_BYTES
            )),
            "File not found"
        );

        fs::remove_dir_all(root).unwrap();
    }
}
