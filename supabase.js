/**
 * supabase.js
 * Handles backend sync with Supabase and fallback to LocalStorage.
 */

class SupabaseManager {
    constructor() {
        this.client = null;
        this.isConnected = false;
        this.loadCredentials();
    }

    /**
     * Loads Supabase credentials from localStorage and initializes the client
     */
    loadCredentials() {
        this.url = localStorage.getItem('supabase_url') || '';
        this.anonKey = localStorage.getItem('supabase_anon_key') || '';
        
        if (this.url && this.anonKey) {
            try {
                if (window.supabase) {
                    this.client = window.supabase.createClient(this.url, this.anonKey);
                    this.isConnected = true;
                } else {
                    console.error("Supabase SDK CDN not loaded yet.");
                }
            } catch (err) {
                console.error("Failed to initialize Supabase client:", err);
                this.isConnected = false;
                this.client = null;
            }
        } else {
            this.isConnected = false;
            this.client = null;
        }
    }

    /**
     * Checks if Supabase client is active and connected
     */
    isSyncActive() {
        return this.isConnected && this.client !== null;
    }

    /**
     * Tests connection credentials without saving them first
     * @param {string} url 
     * @param {string} key 
     */
    async testConnection(url, key) {
        if (!url || !key) return { success: false, message: 'URL and Anon Key are required.' };
        try {
            if (!window.supabase) {
                return { success: false, message: 'Supabase library not loaded. Refresh the page.' };
            }
            const testClient = window.supabase.createClient(url, key);
            // Test query on 'todos' table (limit to 1 row, just to see if table exists and credentials are correct)
            const { data, error } = await testClient
                .from('todos')
                .select('id')
                .limit(1);

            if (error) {
                return { success: false, message: error.message };
            }
            return { success: true, message: 'Connected successfully!' };
        } catch (err) {
            return { success: false, message: err.message || 'Network error connecting to Supabase.' };
        }
    }

    /**
     * Saves credentials and re-initializes client
     */
    async saveCredentials(url, key) {
        const test = await this.testConnection(url, key);
        if (test.success) {
            localStorage.setItem('supabase_url', url);
            localStorage.setItem('supabase_anon_key', key);
            this.url = url;
            this.anonKey = key;
            this.client = window.supabase.createClient(url, key);
            this.isConnected = true;
            return { success: true };
        } else {
            return { success: false, error: test.message };
        }
    }

    /**
     * Clears credentials and returns to offline/local storage mode
     */
    clearCredentials() {
        localStorage.removeItem('supabase_url');
        localStorage.removeItem('supabase_anon_key');
        this.url = '';
        this.anonKey = '';
        this.client = null;
        this.isConnected = false;
    }

    /**
     * Syncs all existing local todos to the newly connected Supabase database
     */
    async syncLocalToSupabase(localTodos) {
        if (!this.isSyncActive() || !localTodos || localTodos.length === 0) return;

        try {
            // Fetch existing todos in supabase to prevent duplicates
            const { data: dbTodos, error: fetchErr } = await this.client
                .from('todos')
                .select('id');

            if (fetchErr) throw fetchErr;
            const dbIds = new Set((dbTodos || []).map(t => t.id));

            // Filter out todos that already exist in Supabase
            const newTodos = localTodos.filter(todo => !dbIds.has(todo.id));

            if (newTodos.length > 0) {
                // Map local todos structure to DB schema (converting timestamp formats if needed)
                const formattedTodos = newTodos.map(todo => ({
                    id: todo.id,
                    title: todo.title,
                    description: todo.description || '',
                    priority: todo.priority || 'medium',
                    category: todo.category || 'General',
                    completed: todo.completed || false,
                    due_date: todo.dueDate ? new Date(todo.dueDate).toISOString() : null,
                    reminder: todo.reminder || false,
                    completed_at: todo.completedAt ? new Date(todo.completedAt).toISOString() : null,
                    created_at: todo.createdAt ? new Date(todo.createdAt).toISOString() : new Date().toISOString()
                }));

                const { error: insertErr } = await this.client
                    .from('todos')
                    .insert(formattedTodos);

                if (insertErr) throw insertErr;
            }
        } catch (err) {
            console.error("Data synchronization error:", err);
            throw err;
        }
    }

    /* =========================================================================
       CRUD OPERATIONS (Transparent fallback to LocalStorage)
       ========================================================================= */

    /**
     * Fetch all todos
     */
    async fetchTodos() {
        if (this.isSyncActive()) {
            try {
                const { data, error } = await this.client
                    .from('todos')
                    .select('*')
                    .order('created_at', { ascending: false });

                if (error) throw error;
                
                // Map DB schema to local app schema
                return data.map(todo => ({
                    id: todo.id,
                    title: todo.title,
                    description: todo.description,
                    priority: todo.priority,
                    category: todo.category,
                    completed: todo.completed,
                    dueDate: todo.due_date,
                    reminder: todo.reminder,
                    completedAt: todo.completed_at,
                    createdAt: todo.created_at
                }));
            } catch (err) {
                console.error("Supabase fetch failed, falling back to LocalStorage:", err);
                // Switch off connection temporarily or just read local storage
                return this.getLocalTodos();
            }
        } else {
            return this.getLocalTodos();
        }
    }

    /**
     * Insert a new todo
     */
    async insertTodo(todo) {
        if (this.isSyncActive()) {
            try {
                const dbTodo = {
                    id: todo.id,
                    title: todo.title,
                    description: todo.description,
                    priority: todo.priority,
                    category: todo.category,
                    completed: todo.completed,
                    due_date: todo.dueDate ? new Date(todo.dueDate).toISOString() : null,
                    reminder: todo.reminder,
                    completed_at: todo.completedAt ? new Date(todo.completedAt).toISOString() : null,
                    created_at: todo.createdAt ? new Date(todo.createdAt).toISOString() : new Date().toISOString()
                };

                const { data, error } = await this.client
                    .from('todos')
                    .insert([dbTodo])
                    .select();

                if (error) throw error;
                
                // Also write to local storage cache to keep local experience instant
                this.saveToLocalCache(todo);
                return true;
            } catch (err) {
                console.error("Supabase insert failed, caching locally:", err);
                this.saveToLocalCache(todo);
                return false;
            }
        } else {
            this.saveToLocalCache(todo);
            return true;
        }
    }

    /**
     * Update an existing todo
     */
    async updateTodo(id, updates) {
        // Prepare DB update map
        const dbUpdates = {};
        if (updates.title !== undefined) dbUpdates.title = updates.title;
        if (updates.description !== undefined) dbUpdates.description = updates.description;
        if (updates.priority !== undefined) dbUpdates.priority = updates.priority;
        if (updates.category !== undefined) dbUpdates.category = updates.category;
        if (updates.completed !== undefined) {
            dbUpdates.completed = updates.completed;
            dbUpdates.completed_at = updates.completed ? new Date().toISOString() : null;
            updates.completedAt = dbUpdates.completed_at; // match local schema
        }
        if (updates.dueDate !== undefined) dbUpdates.due_date = updates.dueDate ? new Date(updates.dueDate).toISOString() : null;
        if (updates.reminder !== undefined) dbUpdates.reminder = updates.reminder;

        // Apply update to local storage
        this.updateLocalCache(id, updates);

        if (this.isSyncActive()) {
            try {
                const { error } = await this.client
                    .from('todos')
                    .update(dbUpdates)
                    .eq('id', id);

                if (error) throw error;
                return true;
            } catch (err) {
                console.error("Supabase update failed:", err);
                return false;
            }
        }
        return true;
    }

    /**
     * Delete a todo
     */
    async deleteTodo(id) {
        // Apply delete to local storage
        this.deleteLocalCache(id);

        if (this.isSyncActive()) {
            try {
                const { error } = await this.client
                    .from('todos')
                    .delete()
                    .eq('id', id);

                if (error) throw error;
                return true;
            } catch (err) {
                console.error("Supabase delete failed:", err);
                return false;
            }
        }
        return true;
    }

    /**
     * Reset/Delete all todos
     */
    async resetAllTodos() {
        localStorage.removeItem('todos');
        
        if (this.isSyncActive()) {
            try {
                // Delete everything. In a simple public setting, we can target all records
                // by deleting where id is not null (since UUIDs are never null).
                const { error } = await this.client
                    .from('todos')
                    .delete()
                    .neq('id', '00000000-0000-0000-0000-000000000000'); // matches all valid UUIDs

                if (error) throw error;
                return true;
            } catch (err) {
                console.error("Supabase global reset failed:", err);
                return false;
            }
        }
        return true;
    }

    /* =========================================================================
       LOCAL STORAGE HELPER CACHE FUNCTIONS
       ========================================================================= */

    getLocalTodos() {
        const raw = localStorage.getItem('todos');
        return raw ? JSON.parse(raw) : [];
    }

    saveToLocalCache(todo) {
        const todos = this.getLocalTodos();
        todos.unshift(todo);
        localStorage.setItem('todos', JSON.stringify(todos));
    }

    updateLocalCache(id, updates) {
        const todos = this.getLocalTodos();
        const idx = todos.findIndex(t => t.id === id);
        if (idx !== -1) {
            todos[idx] = { ...todos[idx], ...updates };
            localStorage.setItem('todos', JSON.stringify(todos));
        }
    }

    deleteLocalCache(id) {
        let todos = this.getLocalTodos();
        todos = todos.filter(t => t.id !== id);
        localStorage.setItem('todos', JSON.stringify(todos));
    }
}

// Attach to window object
window.db = new SupabaseManager();
