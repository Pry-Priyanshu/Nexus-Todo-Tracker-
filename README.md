# Nexus Todo Tracker - Daily Progress Graph & Reminders

A sleek, premium, single-page Todo Tracker with an animated dashboard, progress tracking charts, alarm reminders, and direct Supabase database synchronization.

## Features

1. **Stunning Dashboard UI**: Vibrant dark mode with glassmorphic cards, glowing highlights, and micro-interactions.
2. **Customized Task Management**: Set titles, descriptions, due dates, priority tiers (Low, Medium, High), and category tags.
3. **Daily Progress Graph**: Interactive visualization showing completed tasks per day over the past week (using Chart.js).
4. **Alarm & Reminder System**: Triggers browser notifications and a custom alert with a retro-futuristic synth alarm sound when a task is due.
5. **Supabase Integration**: Real-time sync with Supabase cloud. Automatically falls back to local storage if credentials are not configured.
6. **Instant Reset**: Fully wipe your checklist (with safety confirm confirmation modal).

---

## Setup Instructions

### 1. Set Up Supabase

1. Create a free project at [Supabase](https://supabase.com/).
2. Go to the **SQL Editor** in the Supabase Dashboard and click **New Query**.
3. Copy the contents of [`schema.sql`](file:///d:/todo%20app/schema.sql) and paste it into the SQL Editor, then click **Run**. This will create the `todos` table and set the public RLS policies.
4. Go to **Project Settings** -> **API** to copy your:
   - **Project API URL**
   - **anon public** API Key

### 2. Configure the App

1. Double-click [`index.html`](file:///d:/todo%20app/index.html) to open the app directly in your browser, or serve it using any simple local server.
2. In the top-right corner of the application, click on the **Supabase Settings** (gear icon).
3. Paste your **Supabase URL** and **Anon Key** and click **Save & Sync**.
4. The application will instantly synchronize your current local tasks to the cloud database and keep them in sync moving forward!

---

## Technical Details

- **Frontend**: HTML5, Vanilla CSS Grid/Flexbox, Vanilla ES6 JavaScript.
- **Charts**: Chart.js (via CDN).
- **Icons**: Lucide Icons (via CDN).
- **Backend Sync**: Supabase JS SDK (via CDN).
- **Local Storage Fallback**: Handled transparently if credentials are not specified.
- **Alarm Sound**: Generated programmatically using the browser's Web Audio API (no external file downloads needed).
