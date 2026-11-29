#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let [_, flag, address, session, token] = args.as_slice()
        && flag == "--mcp-stdio"
    {
        ui_designer_lib::mcp::relay::serve(address, session, token);
        return;
    }
    ui_designer_lib::run()
}
