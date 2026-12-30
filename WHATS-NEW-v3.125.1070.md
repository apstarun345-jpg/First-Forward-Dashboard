# What's new in v3.125.1070

## Tag Tracker: faster and smoother search
- Press **Enter** to track a single number (Shift+Enter still makes a new line). Ctrl/Cmd+Enter still works for a list.
- While you type (up to 25 numbers), the page looks them up quietly in the background, so the answer shows the moment you press Enter or Track.
- A number looked up in the last 2 minutes shows at once from the page; the server also keeps each answer for 3 minutes (cleared when a new stock copy comes in). "Not found" and "Google is busy" answers are never kept.
- EIR and GV Master are now asked at the same time, and big lists ask Google three parts at a time instead of one after another.
- The page asks three portions at once and repaints on the next screen frame instead of a fixed 250 ms wait, so results come in smoothly.

## Small fix
- The black dot before "Active" in the Tag Tracker NPCI table is gone (status labels already have their own colour).
