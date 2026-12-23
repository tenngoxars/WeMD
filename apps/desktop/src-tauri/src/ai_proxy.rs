// 受控 AI HTTP 代理：为桌面端转发 OpenAI 兼容请求（支持普通响应与 SSE 流式分片），
// 仅放行 http/https 外网或本地地址，拒绝 tauri.localhost 与其他协议，避免给 http:default 开通配权限。
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::async_runtime::{self, JoinHandle};
use tauri::ipc::Channel;
use tauri::Url;
use tauri_plugin_http::reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use tauri_plugin_http::reqwest::{Client, Method};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);
const ALLOWED_HEADERS: &[&str] = &[
    "accept",
    "authorization",
    "content-type",
    "http-referer",
    "user-agent",
    "x-title",
];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiHttpRequest {
    pub request_id: String,
    pub url: String,
    pub method: String,
    #[serde(default)]
    pub headers: HashMap<String, String>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase", tag = "event", content = "data")]
pub enum AiHttpStreamEvent {
    Meta {
        status: u16,
        content_type: Option<String>,
    },
    Chunk {
        text: String,
    },
    Done,
    Error {
        message: String,
        is_timeout: bool,
    },
}

struct ActiveTask {
    token: u64,
    handle: JoinHandle<()>,
}

static CLIENT: OnceLock<Client> = OnceLock::new();
static ACTIVE_TASKS: OnceLock<Mutex<HashMap<String, ActiveTask>>> = OnceLock::new();
static NEXT_TOKEN: AtomicU64 = AtomicU64::new(1);

fn client() -> &'static Client {
    CLIENT.get_or_init(|| {
        Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .build()
            .expect("构建 AI HTTP 客户端失败")
    })
}

fn active_tasks() -> &'static Mutex<HashMap<String, ActiveTask>> {
    ACTIVE_TASKS.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(crate) fn validate_ai_url(raw: &str) -> Result<Url, String> {
    let trimmed = raw.trim();
    let parsed = Url::parse(trimmed).map_err(|_| "无效的请求地址".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("仅支持 http 或 https 请求地址".to_string());
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| "不允许请求该目标地址".to_string())?;
    if host == "tauri.localhost" || host.ends_with(".tauri.localhost") {
        return Err("不允许请求该目标地址".to_string());
    }
    Ok(parsed)
}

pub(crate) fn validate_ai_method(raw: &str) -> Result<Method, String> {
    match raw.trim().to_ascii_uppercase().as_str() {
        "GET" => Ok(Method::GET),
        "POST" => Ok(Method::POST),
        _ => Err("仅支持 GET 或 POST 请求".to_string()),
    }
}

fn build_headers(raw: &HashMap<String, String>) -> Result<HeaderMap, String> {
    let mut map = HeaderMap::new();
    for (key, value) in raw {
        let lower = key.trim().to_ascii_lowercase();
        if !ALLOWED_HEADERS.contains(&lower.as_str()) {
            continue;
        }
        let name =
            HeaderName::from_bytes(lower.as_bytes()).map_err(|_| format!("非法请求头: {key}"))?;
        let val = HeaderValue::from_str(value.trim())
            .map_err(|_| format!("请求头 {key} 包含非法字符"))?;
        map.insert(name, val);
    }
    Ok(map)
}

/// 从待处理字节缓冲中切出合法 UTF-8 前缀，把末尾被分片截断的不完整多字节字符留给下一片拼合
pub(crate) fn drain_valid_utf8(pending: &mut Vec<u8>) -> String {
    let mut out = String::new();
    loop {
        match std::str::from_utf8(pending) {
            Ok(valid) => {
                out.push_str(valid);
                pending.clear();
                break;
            }
            Err(err) => {
                let valid_up_to = err.valid_up_to();
                if valid_up_to > 0 {
                    out.push_str(
                        std::str::from_utf8(&pending[..valid_up_to])
                            .expect("valid_up_to 之前必为合法 UTF-8"),
                    );
                }
                match err.error_len() {
                    Some(invalid_len) => {
                        out.push(char::REPLACEMENT_CHARACTER);
                        pending.drain(..valid_up_to + invalid_len);
                    }
                    None => {
                        pending.drain(..valid_up_to);
                        break;
                    }
                }
            }
        }
    }
    out
}

fn finish_task(request_id: &str, token: u64) {
    if let Ok(mut map) = active_tasks().lock() {
        if map.get(request_id).is_some_and(|entry| entry.token == token) {
            map.remove(request_id);
        }
    }
}

#[tauri::command]
pub fn ai_http_fetch(
    request: AiHttpRequest,
    on_event: Channel<AiHttpStreamEvent>,
) -> Result<(), String> {
    let request_id = request.request_id.trim().to_string();
    if request_id.is_empty() {
        return Err("缺少请求标识".to_string());
    }
    let url = validate_ai_url(&request.url)?;
    let method = validate_ai_method(&request.method)?;
    let headers = build_headers(&request.headers)?;
    let body = request.body;
    let timeout = request.timeout_ms.filter(|&ms| ms > 0).map(Duration::from_millis);

    let token = NEXT_TOKEN.fetch_add(1, Ordering::Relaxed);
    let task_id = request_id.clone();

    // 在持锁期间 spawn 并插入表项，确保极快结束的任务不会在 insert 之前跑完 finish_task 导致表项泄漏
    let mut map = active_tasks()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let handle = async_runtime::spawn(async move {
        let mut req = client().request(method, url).headers(headers);
        if let Some(payload) = body {
            req = req.body(payload);
        }
        if let Some(limit) = timeout {
            req = req.timeout(limit);
        }

        let mut response = match req.send().await {
            Ok(resp) => resp,
            Err(err) => {
                let _ = on_event.send(AiHttpStreamEvent::Error {
                    message: err.to_string(),
                    is_timeout: err.is_timeout(),
                });
                finish_task(&task_id, token);
                return;
            }
        };

        let status = response.status().as_u16();
        let content_type = response
            .headers()
            .get(tauri_plugin_http::reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());

        if on_event
            .send(AiHttpStreamEvent::Meta {
                status,
                content_type,
            })
            .is_err()
        {
            finish_task(&task_id, token);
            return;
        }

        let mut pending = Vec::new();
        loop {
            match response.chunk().await {
                Ok(Some(bytes)) => {
                    pending.extend_from_slice(&bytes);
                    let text = drain_valid_utf8(&mut pending);
                    if !text.is_empty()
                        && on_event.send(AiHttpStreamEvent::Chunk { text }).is_err()
                    {
                        break;
                    }
                }
                Ok(None) => {
                    if !pending.is_empty() {
                        let text = String::from_utf8_lossy(&pending).into_owned();
                        let _ = on_event.send(AiHttpStreamEvent::Chunk { text });
                    }
                    let _ = on_event.send(AiHttpStreamEvent::Done);
                    break;
                }
                Err(err) => {
                    let _ = on_event.send(AiHttpStreamEvent::Error {
                        message: err.to_string(),
                        is_timeout: err.is_timeout(),
                    });
                    break;
                }
            }
        }

        finish_task(&task_id, token);
    });

    if let Some(prev) = map.insert(request_id, ActiveTask { token, handle }) {
        prev.handle.abort();
    }

    Ok(())
}

#[tauri::command]
pub fn ai_http_cancel(request_id: String) {
    if let Ok(mut map) = active_tasks().lock() {
        if let Some(entry) = map.remove(request_id.trim()) {
            entry.handle.abort();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{drain_valid_utf8, validate_ai_method, validate_ai_url};

    #[test]
    fn allows_only_http_and_https_non_tauri_urls() {
        assert!(validate_ai_url("https://api.openai.com/v1/models").is_ok());
        assert!(validate_ai_url("http://127.0.0.1:11434/v1/chat/completions").is_ok());
        assert!(validate_ai_url("http://localhost:3000/v1/models").is_ok());

        assert!(validate_ai_url("").is_err());
        assert!(validate_ai_url("api.openai.com/v1/models").is_err());
        assert!(validate_ai_url("file:///etc/passwd").is_err());
        assert!(validate_ai_url("tauri://localhost/index.html").is_err());
        assert!(validate_ai_url("http://tauri.localhost/v1/models").is_err());
        assert!(validate_ai_url("https://tauri.localhost/v1/models").is_err());
        assert!(validate_ai_url("https://sub.tauri.localhost/v1/models").is_err());
        assert!(validate_ai_url("javascript:alert(1)").is_err());
    }

    #[test]
    fn allows_only_get_and_post() {
        assert!(validate_ai_method("GET").is_ok());
        assert!(validate_ai_method("post").is_ok());
        assert!(validate_ai_method("DELETE").is_err());
        assert!(validate_ai_method("PUT").is_err());
    }

    #[test]
    fn preserves_split_multibyte_utf8_across_chunks() {
        let bytes = "你好世界".as_bytes();
        let mut pending = bytes[..4].to_vec();
        assert_eq!(drain_valid_utf8(&mut pending), "你");
        assert_eq!(pending.len(), 1);

        pending.extend_from_slice(&bytes[4..]);
        assert_eq!(drain_valid_utf8(&mut pending), "好世界");
        assert!(pending.is_empty());
    }

    #[test]
    fn replaces_invalid_utf8_without_looping() {
        let mut pending = vec![0xff, b'a', b'b'];
        assert_eq!(drain_valid_utf8(&mut pending), "\u{FFFD}ab");
        assert!(pending.is_empty());
    }
}
