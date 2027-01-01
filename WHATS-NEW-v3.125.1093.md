# What's new in v3.125.1093

## Expected this month and Dispatch: from each agent's own pace
Before, both came from "this month's total ÷ days gone", so an agent who started on the 20th looked four times slower than he is, every number fell to 0 on the 1st, and a slow first week pulled the whole month down.

Now (Master Search: Expected this month, Dispatch, cover, the TL's team list and the Direct agent tag plan):
- The count starts on the agent's **first sale**, or on his **restart** after 14+ quiet days.
- At most the **last 28 days**, with the **last 7 days counted double**, so a change shows quickly.
- Only **finished days** count (today is still running).
- **Expected this month** = sold so far + pace × the days left, with each day weighted by how that weekday usually goes for the channel (Sundays are slow). It also shows a **range** (low – high), the pace per day, and whether the agent started or restarted this month.
- Each class (VC4 / VC20, VC5, VC6, VC7, VC12, VC16) has its own pace, so Dispatch is worked out class by class.
- When the day-by-day rows cannot be matched to a person, the old way is kept, so no number goes blank.

## Tag Request: the right quantity
- The **Suggested qty** in the request form (logged-in users) now uses the same pace: pace × (dispatch days + the courier's days to that PIN) − stock − tags already asked for (pending / approved requests). The line under it shows the pace, the courier days, what is already asked and the expected number this month.
- The class rows (VC4/VC20, VC5+) and the total now always add up to the same numbers.
