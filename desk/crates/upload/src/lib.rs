#![forbid(unsafe_code)]

pub trait PudduPicClient {}

#[derive(Debug, Default)]
pub struct UnimplementedClient;

impl PudduPicClient for UnimplementedClient {}
