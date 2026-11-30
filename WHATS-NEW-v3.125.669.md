# v3.125.669

- After a deploy or restart, the saved EIR days (used by Full report and issuance lists) are restored first, 5 seconds after start, instead of waiting in the boot queue behind heavy jobs. The restore status and any error are shown in the EIR raw status.
