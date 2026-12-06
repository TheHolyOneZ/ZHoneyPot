use crate::domain::alert::EventKind;
use notify::{
    event::{AccessKind, ModifyKind},
    EventKind as NotifyKind,
};

pub fn classify(kind: &NotifyKind) -> Option<EventKind> {
    match kind {
        NotifyKind::Access(AccessKind::Close(_)) => None,
        NotifyKind::Access(_) => Some(EventKind::Read),
        NotifyKind::Modify(ModifyKind::Name(_)) => Some(EventKind::Rename),
        NotifyKind::Modify(ModifyKind::Metadata(_)) => Some(EventKind::Attr),
        NotifyKind::Modify(_) => Some(EventKind::Write),
        NotifyKind::Remove(_) => Some(EventKind::Delete),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify::event::{AccessMode, MetadataKind, RemoveKind};

    #[test]
    fn close_events_do_not_raise_reads() {
        assert!(classify(&NotifyKind::Access(AccessKind::Close(AccessMode::Write))).is_none());
        assert!(matches!(classify(&NotifyKind::Access(AccessKind::Open(AccessMode::Any))), Some(EventKind::Read)));
        assert!(matches!(classify(&NotifyKind::Modify(ModifyKind::Metadata(MetadataKind::Permissions))), Some(EventKind::Attr)));
        assert!(matches!(classify(&NotifyKind::Remove(RemoveKind::File)), Some(EventKind::Delete)));
    }
}
