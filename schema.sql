-- SQL Schema for Todo Tracker Application
-- Run this script in your Supabase SQL Editor.

-- 1. Create the todos table
CREATE TABLE IF NOT EXISTS public.todos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    category TEXT DEFAULT 'General',
    completed BOOLEAN DEFAULT FALSE NOT NULL,
    due_date TIMESTAMPTZ,
    reminder BOOLEAN DEFAULT FALSE,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

-- 3. Create RLS Policies
-- For simplicity, since there's no auth required by the user's prompt (simple Supabase),
-- we allow public access (read, write, delete) to this table.
-- You can lock this down later with Supabase Auth if needed.

CREATE POLICY "Allow public select" 
ON public.todos FOR SELECT 
USING (true);

CREATE POLICY "Allow public insert" 
ON public.todos FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Allow public update" 
ON public.todos FOR UPDATE 
USING (true)
WITH CHECK (true);

CREATE POLICY "Allow public delete" 
ON public.todos FOR DELETE 
USING (true);
