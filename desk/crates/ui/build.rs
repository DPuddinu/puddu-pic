fn main() {
    #[cfg(windows)]
    {
        println!("cargo:rerun-if-changed=assets/desk.rc");
        println!("cargo:rerun-if-changed=assets/desk.ico");
        embed_resource::compile("assets/desk.rc", embed_resource::NONE)
            .manifest_optional()
            .expect("compile Desk icon");
    }
}
