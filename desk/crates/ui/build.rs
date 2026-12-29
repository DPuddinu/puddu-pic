fn main() {
    #[cfg(windows)]
    {
        println!("cargo:rerun-if-changed=assets/desk.rc");
        println!("cargo:rerun-if-changed=assets/desk.ico");
        if let Err(err) =
            embed_resource::compile("assets/desk.rc", embed_resource::NONE).manifest_optional()
        {
            eprintln!("failed to compile Desk icon: {err}");
            std::process::exit(1);
        }
    }
}
