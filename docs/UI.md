# Design system and screen architecture

**Idea: a clean ledger.** Money is right-aligned in tabular numerals; totals carry an accountant's double rule. Everything else stays quiet.
**Tokens:** `frontend/src/index.css`. IBM Plex Sans; ink navy, ledger teal, white on mist. Spacing in 4px steps.
**Layout:** fixed sidebar on desktop, menu drawer on phones. Every page: title + one primary action, filters, content.
**States:** every data view has loading, error (with retry), empty and success messages. Status is always a word, never colour alone.
**Access:** labelled fields, visible focus, keyboard-operable controls, native dialogs.

Templates: **L** list (filters, table, pagination) · **F** form · **D** detail · **O** overview (totals, charts) · **R** report (filters, preview, export)

| # | Screen | Route | Type | Access | Tables | Phase |
|--|--|--|--|--|--|--|
|1|Login|/login|F|public|users|1|
|2|Password recovery|/recover|F|public|users, reset tokens (new)|1|
|3|Main dashboard|/|O|both|fees, payments, expenses|6|
|4|Students directory|/students|L|both|students|2|
|5|Student registration|/students/new|F|both*|students|2|
|6|Student profile|/students/:id|D|both|students, fees|2|
|7|Financial history|/students/:id/history|L|both|payments, receipts|4|
|8|Academic periods|/periods|L|owner edits|academic_periods|3|
|9|Fee assignments|/fees|L|owner edits|fee_assignments|3|
|10|Fee tracking|/fees/tracking|L|both|fees, payments|3|
|11|Outstanding balances|/balances|L|both|fees, payments|3|
|12|Record payment|/payments/new|F|both|payments|4|
|13|Payment verification|/payments/verify|L|by permission|payments|4|
|14|Transaction details|/payments/:id|D|both|payments, webhook events|4|
|15|Receipts|/receipts|L|both|receipts|4|
|16|Expense overview|/expenses|O|both|expenses|5|
|17|Record expense|/expenses/new|F|both|expenses|5|
|18|Expense history|/expenses/history|L|both|expenses, audit_logs|5|
|19|Expense categories|/expenses/categories|L|owner|expense_categories|5|
|20|Financial reports|/reports|R|both|payments, expenses|6|
|21|Balance reports|/reports/balances|R|both|fees, payments|6|
|22|Financial statements|/reports/statements|R|both|payments, expenses|6|
|23|Export center|/reports/exports|L|both|export history (new)|6|
|24|Users|/users|L|owner|users|1|
|25|Audit logs|/audit|L|owner|audit_logs|7|
|26|System settings|/settings|F|owner|system_settings|7|
|27|Security and backups|/security|D|owner|users, backup status|7|

\* Accountant registers students only if authorised.

A screen is done only when its API, permissions, all states and phone layout have been tested.
