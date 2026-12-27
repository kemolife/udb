//! Business rules compiled from `features/*.fel`. There is no other code here:
//! the callers translate the app's own types.

#[rustfmt::skip]
pub mod ai_access;
#[rustfmt::skip]
pub mod ai_system_data;
#[rustfmt::skip]
pub mod app;
#[rustfmt::skip]
pub mod cell_edit;
#[rustfmt::skip]
pub mod production_writes;
