# Locked UI decisions

- Desktop website chat is a floating bottom-right window, with no side panel or page squeeze. [Owner rule, 2026-12-15](../../AGENTS.md#locked-design-decisions-owner-rule-2026-12-15).
- Browser UI supports five languages, with browser-local persistence, English default/fallback, fixed BCP-47 mappings, lazy atomic loading, pure-text variables/plurals and state-preserving in-place switching. Business data and exported/statutory documents remain outside UI translation. [Recorded 2026-07-26](../../CHANGELOG.md#documented-2026-07-26--task-136-canonical-ui-i18n-contract); [current contract](../I18N.md).
