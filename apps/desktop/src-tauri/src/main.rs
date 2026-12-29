// WeMD 桌面端（Tauri 2）：只负责组装插件、命令与主窗口。命令返回值与 Electron IPC 保持同形，供 bridge.js 直接转交前端
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(feature = "automation")]
mod automation;
mod ai_proxy;
mod clipboard;
mod download;
mod files;
mod folders;
mod images;
mod migration;
// 菜单只在 macOS 安装，其余平台仍参与编译检查
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
mod menu;
mod watcher;
mod workspace;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, Emitter, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

/// 标记前端是否已挂载关窗前保存守卫；欢迎页或前端未就绪时直接放行关闭
#[derive(Default)]
struct CloseGuard {
    enabled: AtomicBool,
}

#[tauri::command]
fn window_set_close_guard(enabled: bool, state: State<CloseGuard>) {
    state.enabled.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
fn window_confirm_close(window: WebviewWindow, state: State<CloseGuard>) -> Result<(), String> {
    state.enabled.store(false, Ordering::SeqCst);
    window.destroy().map_err(|error| error.to_string())
}

fn is_external_http_url(url: &str) -> bool {
    let Ok(parsed) = Url::parse(url) else {
        return false;
    };
    matches!(parsed.scheme(), "http" | "https") && parsed.host_str() != Some("tauri.localhost")
}

/// 只放行 http/https，与 Electron 版一致；失败时向前端返回错误，避免静默无响应
#[tauri::command]
fn open_external(url: String, app: AppHandle) -> Result<(), String> {
    if !is_external_http_url(&url) {
        return Ok(());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|error| error.to_string())
}

/// 能否应用内自更新：Linux 只有 AppImage 能替换自身，deb 等系统包交给包管理器
#[tauri::command]
fn updater_supported() -> bool {
    cfg!(any(target_os = "macos", target_os = "windows")) || std::env::var_os("APPIMAGE").is_some()
}

fn main() {
    let builder = tauri::Builder::default()
        // 必须最先注册：第二次启动时聚焦已有窗口后直接退出
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        // 关闭默认点击劫持脚本：它调用的 plugin:opener|open_url 未在 capabilities 放行，
        // 且会 preventDefault 屏蔽下方 on_new_window；外链统一走 on_new_window 与 open_external
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(files::Workspace::default())
        .manage(CloseGuard::default())
        .register_asynchronous_uri_scheme_protocol(
            images::LOCAL_FILE_SCHEME,
            |ctx, request, responder| {
                let root = ctx
                    .app_handle()
                    .try_state::<files::Workspace>()
                    .and_then(|ws| ws.get());
                let raw_path = request.uri().path().to_string();
                tauri::async_runtime::spawn_blocking(move || {
                    responder.respond(images::serve_protocol_request(root.as_deref(), &raw_path));
                });
            },
        );
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu::build).on_menu_event(menu::on_event);
    builder
        .invoke_handler(tauri::generate_handler![
            files::workspace_select,
            files::workspace_set,
            files::file_list,
            files::file_read,
            images::file_read_image,
            files::file_create,
            files::file_save,
            files::file_rename,
            files::file_delete,
            files::file_reveal,
            folders::folder_create,
            folders::folder_rename,
            folders::folder_move,
            folders::folder_move_folder,
            folders::folder_inspect,
            folders::folder_delete,
            files::theme_read,
            files::theme_write,
            files::snippet_read,
            files::snippet_write,
            clipboard::clipboard_write_html,
            clipboard::clipboard_write_text,
            clipboard::clipboard_read_image,
            clipboard::clipboard_read_text,
            clipboard::clipboard_image_files,
            clipboard::clipboard_read_image_file,
            open_external,
            updater_supported,
            ai_proxy::ai_http_fetch,
            ai_proxy::ai_http_cancel,
            window_set_close_guard,
            window_confirm_close,
            migration::migration_delete,
            migration::migration_take_hint,
        ])
        .setup(|app| {
            let opener_handle = app.handle().clone();
            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("WeMD")
                .inner_size(1280.0, 800.0)
                .min_inner_size(1100.0, 640.0)
                .maximized(true)
                // 侧边栏拖放走 HTML5 drop，关闭原生拖放接管
                .disable_drag_drop_handler()
                // wry 默认拦截所有新窗口请求（target="_blank" / window.open），统一转交系统浏览器打开
                .on_new_window(move |url, _features| {
                    if is_external_http_url(url.as_str()) {
                        if let Err(error) =
                            opener_handle.opener().open_url(url.as_str(), None::<&str>)
                        {
                            eprintln!("[WeMD] 打开外部链接失败：{error}");
                        }
                    }
                    NewWindowResponse::Deny
                })
                .on_download(download::handle)
                .initialization_script(include_str!("bridge.js"));
            // Electron 设置迁移：必须在页面脚本之前写入 localStorage，挂载时才不会把旧值写回
            let builder = match migration::init_script(app.handle()) {
                Some(script) => builder.initialization_script(script),
                None => builder,
            };
            // 标题栏与 Electron 版一致：macOS 隐藏标题栏保留红绿灯，Windows 无边框由前端画按钮
            #[cfg(target_os = "macos")]
            let builder = builder
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                // 红绿灯组与 54px 高、上移 16px 的标题卡片垂直居中，
                // 水平居中于卡片为红绿灯预留的 80px 左侧空间
                .traffic_light_position(tauri::LogicalPosition::new(38.0, 45.0));
            #[cfg(target_os = "windows")]
            let builder = builder.decorations(false).on_web_resource_request(|request, response| {
                use std::borrow::Cow;
                use tauri::http::{header, HeaderValue, StatusCode};

                // 桌面资源已打包；退出旧版 PWA 缓存，但不清理用户存储。
                match request.uri().path() {
                    "/sw.js" => {
                        *response.body_mut() = Cow::Borrowed(include_bytes!("retire-pwa-worker.js"));
                    }
                    "/registerSW.js" => {
                        *response.status_mut() = StatusCode::NO_CONTENT;
                        *response.body_mut() = Cow::Borrowed(b"");
                    }
                    _ => return,
                }
                response
                    .headers_mut()
                    .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            });
            let main_window = builder.build()?;
            let guard_window = main_window.clone();
            main_window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let enabled = guard_window
                        .state::<CloseGuard>()
                        .enabled
                        .load(Ordering::SeqCst);
                    if enabled {
                        api.prevent_close();
                        if guard_window.emit("window:close-requested", ()).is_err() {
                            guard_window
                                .state::<CloseGuard>()
                                .enabled
                                .store(false, Ordering::SeqCst);
                            let _ = guard_window.destroy();
                        }
                    }
                }
            });
            #[cfg(feature = "automation")]
            automation::start(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("WeMD 启动失败");
}

#[cfg(test)]
mod tests {
    use super::is_external_http_url;

    #[test]
    fn allows_only_external_http_and_https_urls() {
        assert!(is_external_http_url("https://img.wemd.app/fonts/wenkai/OFL.txt"));
        assert!(is_external_http_url("http://example.com/license"));
        assert!(is_external_http_url("HTTPS://wemd.app/docs"));
        assert!(!is_external_http_url("http://tauri.localhost/index.html"));
        assert!(!is_external_http_url("https://tauri.localhost/index.html"));
        assert!(!is_external_http_url("tauri://localhost/index.html"));
        assert!(!is_external_http_url("javascript:alert(1)"));
        assert!(!is_external_http_url("file:///C:/Windows/System32/cmd.exe"));
        assert!(!is_external_http_url(""));
    }
}
