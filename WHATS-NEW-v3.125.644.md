# v3.125.644

- Tag Needs Agents and the Home dispatch-priority counts now ignore agents / TLs that are not really issuing tags (under 0.4 tags per day, counting last month's average too). Example: a TL with only 3 tags in a month no longer shows as High.
- The saved list carries a rule version, so an admin session rebuilds it right after this release.
