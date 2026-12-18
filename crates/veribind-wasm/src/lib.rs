//! Single-threaded, synchronous ABI. JS copies the input after reserve,
//! then copies the result before the next call. No pointer is accepted from JS.
use std::cell::RefCell;
use veribind_core::{LIMIT, audit};
thread_local! {
 static INPUT:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
 static OUTPUT:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
}
// SAFETY: all exports are uniquely prefixed in this standalone cdylib.
#[unsafe(no_mangle)]
pub extern "C" fn vb_reserve(len: usize) -> *mut u8 {
    INPUT.with_borrow_mut(|b| {
        b.clear();
        if len > LIMIT {
            return std::ptr::null_mut();
        }
        b.resize(len, 0);
        b.as_mut_ptr()
    })
}
// SAFETY: unique symbol in this standalone module.
#[unsafe(no_mangle)]
pub extern "C" fn vb_run() -> *const u8 {
    let result = INPUT.with_borrow(|b| audit(b));
    OUTPUT.with_borrow_mut(|o| {
        o.clear();
        let written = match result {
            Ok(r) => serde_json::to_writer(&mut *o, &r),
            Err(e) => serde_json::to_writer(&mut *o, &serde_json::json!({"error":e})),
        };
        if written.is_err() {
            o.clear()
        }
        o.as_ptr()
    })
}
// SAFETY: unique symbol in this standalone module.
#[unsafe(no_mangle)]
pub extern "C" fn vb_len() -> usize {
    OUTPUT.with_borrow(Vec::len)
}
