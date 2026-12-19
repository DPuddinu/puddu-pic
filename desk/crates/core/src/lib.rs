#![forbid(unsafe_code)]

pub mod compress;
pub mod cull;
pub mod decode;
pub mod index;
pub mod rate;
pub mod scan;
pub mod thumb_cache;

pub use compress::{
    CompressOptions, CompressOutcome, CompressProgress, compress_many, default_compressed_dir,
};
pub use cull::{CullOutcome, CullProgress, copy_many, default_selects_dir, move_many};
pub use decode::{Raster, decode_fit, decode_jpeg_bytes};
pub use index::{CullMark, PhotoId, PhotoIndex, PhotoKind, PhotoMeta, ViewFilter};
pub use rate::{read_rating, write_rating};
pub use scan::{RAW_EXTENSIONS, classify, scan_dir};
pub use thumb_cache::{load_or_decode as load_thumb, load_thumbs_parallel};
