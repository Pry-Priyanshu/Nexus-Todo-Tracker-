/**
 * app.js
 * Main controller for the Nexus Todo Tracker
 */

// Global State
let state = {
    todos: [],
    categories: ['Work', 'Personal', 'Health', 'Finance', 'Shopping'],
    currentStatusFilter: 'all',
    currentCategoryFilter: 'All',
    currentPriorityFilter: 'All',
    searchQuery: '',
    chart: null,
    alarmSynth: null,
    activeRingingTodo: null
};

// Web Audio API Alarm sound synthesizer
class AlarmSynthesizer {
    constructor() {
        this.ctx = null;
        this.osc1 = null;
        this.osc2 = null;
        this.gain = null;
        this.isPlaying = false;
        this.pulseInterval = null;
    }

    start() {
        if (this.isPlaying) return;
        try {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.gain = this.ctx.createGain();
            this.gain.connect(this.ctx.destination);
            this.gain.gain.setValueAtTime(0, this.ctx.currentTime);
            
            this.isPlaying = true;

            // Pulsing alarm beat
            this.pulseInterval = setInterval(() => {
                if (!this.isPlaying || !this.ctx) return;
                const now = this.ctx.currentTime;
                
                // Create two oscillators for a cool dual-tone synth ring
                const o1 = this.ctx.createOscillator();
                const o2 = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                
                o1.type = 'sine';
                o1.frequency.setValueAtTime(880, now); // high pitch
                
                o2.type = 'sawtooth';
                o2.frequency.setValueAtTime(440, now); // low octave rich tone
                
                g.gain.setValueAtTime(0, now);
                g.gain.linearRampToValueAtTime(0.25, now + 0.05);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
                
                o1.connect(g);
                o2.connect(g);
                g.connect(this.gain);
                
                o1.start(now);
                o2.start(now);
                
                o1.stop(now + 0.45);
                o2.stop(now + 0.45);
            }, 600);

            // Turn master volume on
            this.gain.gain.setValueAtTime(0.4, this.ctx.currentTime);

        } catch (e) {
            console.error("Web Audio API is not supported or failed to initialize:", e);
        }
    }

    stop() {
        if (!this.isPlaying) return;
        this.isPlaying = false;
        if (this.pulseInterval) {
            clearInterval(this.pulseInterval);
            this.pulseInterval = null;
        }
        if (this.gain && this.ctx) {
            try {
                this.gain.gain.setValueAtTime(0, this.ctx.currentTime);
                setTimeout(() => {
                    if (this.ctx && this.ctx.state !== 'closed') {
                        this.ctx.close();
                    }
                }, 100);
            } catch(e) {
                console.error(e);
            }
        }
        this.ctx = null;
        this.gain = null;
    }
}

// Instantiate sound alarm
state.alarmSynth = new AlarmSynthesizer();

/* =========================================================================
   DOM ELEMENTS
   ========================================================================= */
const elements = {
    // Clock
    currentTimeText: document.getElementById('current-time-text'),
    currentDateText: document.getElementById('current-date-text'),
    
    // Status badges & buttons
    supabaseStatusBadge: document.getElementById('supabase-status-badge'),
    openSettingsBtn: document.getElementById('open-settings-btn'),
    
    // Todo form
    todoForm: document.getElementById('todo-form'),
    taskTitle: document.getElementById('task-title'),
    taskDesc: document.getElementById('task-desc'),
    taskCategory: document.getElementById('task-category'),
    customCategoryInput: document.getElementById('custom-category-input'),
    taskDue: document.getElementById('task-due'),
    taskReminder: document.getElementById('task-reminder'),
    
    // Todo List
    todoListContainer: document.getElementById('todo-list-container'),
    emptyStateView: document.getElementById('empty-state-view'),
    totalTasksPill: document.getElementById('total-tasks-pill'),
    
    // Filters & Search
    searchTasks: document.getElementById('search-tasks'),
    filterCategorySelect: document.getElementById('filter-category-select'),
    filterPrioritySelect: document.getElementById('filter-priority-select'),
    statusTabs: document.querySelectorAll('.status-tab'),
    
    // Stats Counter
    statTotal: document.getElementById('stat-total'),
    statPending: document.getElementById('stat-pending'),
    statCompleted: document.getElementById('stat-completed'),
    statRate: document.getElementById('stat-rate'),
    
    // Alarm list
    alarmListContainer: document.getElementById('alarm-list-container'),
    emptyAlarmsView: document.getElementById('empty-alarms-view'),
    
    // Global Actions
    systemResetBtn: document.getElementById('system-reset-btn'),
    
    // Settings Modal
    settingsModal: document.getElementById('settings-modal'),
    closeSettingsModalBtn: document.getElementById('close-settings-modal-btn'),
    settingsForm: document.getElementById('settings-form'),
    dbUrl: document.getElementById('db-url'),
    dbAnonKey: document.getElementById('db-anon-key'),
    toggleAnonKeyBtn: document.getElementById('toggle-anon-key-btn'),
    keyEyeIcon: document.getElementById('key-eye-icon'),
    settingsConnStatus: document.getElementById('settings-conn-status'),
    settingsConnText: document.getElementById('settings-conn-text'),
    clearCredentialsBtn: document.getElementById('clear-credentials-btn'),
    
    // Reset Confirm Modal
    resetConfirmModal: document.getElementById('reset-confirm-modal'),
    confirmResetWipeBtn: document.getElementById('confirm-reset-wipe-btn'),
    cancelResetWipeBtn: document.getElementById('cancel-reset-wipe-btn'),
    
    // Alarm ringing modal
    alarmTriggerModal: document.getElementById('alarm-trigger-modal'),
    ringingTaskTitle: document.getElementById('ringing-task-title'),
    ringingTaskDesc: document.getElementById('ringing-task-desc'),
    alarmSnoozeBtn: document.getElementById('alarm-snooze-btn'),
    alarmDismissBtn: document.getElementById('alarm-dismiss-btn'),
    
    // Toast
    toastContainer: document.getElementById('toast-container')
};

/* =========================================================================
   INITIALIZATION
   ========================================================================= */
document.addEventListener('DOMContentLoaded', async () => {
    // 1. Clock Startup
    startClock();
    
    // 2. Request Notification Permission
    if (("Notification" in window) && Notification.permission === "default") {
        Notification.requestPermission();
    }
    
    // 3. Update connection status display
    updateConnectionStatusUI();
    
    // 4. Initialize chart
    initializeChart();
    
    // 5. Fetch and render list
    await reloadTodos();
    
    // 6. Setup Category dropdowns
    repopulateCategorySelectors();
    
    // 7. Start Alarm check background loops (runs every 1.5 seconds)
    setInterval(checkAlarms, 1500);
    
    // 8. Event Listeners Setup
    setupEventListeners();
});

/* =========================================================================
   CLOCK & ALARMS RUNTIMES
   ========================================================================= */
function startClock() {
    const updateTime = () => {
        const now = new Date();
        // Time
        elements.currentTimeText.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        // Date
        elements.currentDateText.textContent = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    };
    updateTime();
    setInterval(updateTime, 1000);
}

function checkAlarms() {
    if (state.activeRingingTodo) return; // Keep alarm ringing if already active

    const now = new Date().getTime();
    
    const alarmCandidates = state.todos.filter(todo => 
        !todo.completed && 
        todo.reminder && 
        todo.dueDate && 
        new Date(todo.dueDate).getTime() <= now
    );
    
    if (alarmCandidates.length > 0) {
        // Trigger the oldest due task first
        alarmCandidates.sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
        triggerAlarm(alarmCandidates[0]);
    }
}

function triggerAlarm(todo) {
    state.activeRingingTodo = todo;
    
    // Render details in the modal
    elements.ringingTaskTitle.textContent = todo.title;
    elements.ringingTaskDesc.textContent = todo.description || 'No description provided.';
    
    // Open modal
    elements.alarmTriggerModal.classList.remove('hidden');
    
    // Sound Synth Alarm
    state.alarmSynth.start();
    
    // HTML5 System Notification (if permitted)
    if ("Notification" in window && Notification.permission === "granted") {
        new Notification(`Task Due: ${todo.title}`, {
            body: todo.description || 'Time to get it done!',
            icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="%238B5CF6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>'
        });
    }
}

/* =========================================================================
   UI SYNC & RENDERERS
   ========================================================================= */
async function reloadTodos() {
    state.todos = await window.db.fetchTodos();
    
    // Sync Categories list based on active tasks to support dynamic filters
    const localCategories = new Set(['Work', 'Personal', 'Health', 'Finance', 'Shopping']);
    state.todos.forEach(t => {
        if (t.category) localCategories.add(t.category);
    });
    state.categories = Array.from(localCategories);
    
    repopulateCategorySelectors();
    renderTodoList();
    renderStats();
    updateChart();
    renderAlarmList();
}

function renderTodoList() {
    const container = elements.todoListContainer;
    container.innerHTML = '';
    
    // Filter array
    const filtered = state.todos.filter(todo => {
        // Status filter
        if (state.currentStatusFilter === 'active' && todo.completed) return false;
        if (state.currentStatusFilter === 'completed' && !todo.completed) return false;
        
        // Category filter
        if (state.currentCategoryFilter !== 'All' && todo.category !== state.currentCategoryFilter) return false;
        
        // Priority filter
        if (state.currentPriorityFilter !== 'All' && todo.priority !== state.currentPriorityFilter) return false;
        
        // Search Query filter
        if (state.searchQuery) {
            const query = state.searchQuery.toLowerCase();
            const titleMatch = todo.title.toLowerCase().includes(query);
            const descMatch = (todo.description || '').toLowerCase().includes(query);
            if (!titleMatch && !descMatch) return false;
        }
        
        return true;
    });

    // Check empty state
    if (filtered.length === 0) {
        elements.emptyStateView.classList.remove('hidden');
    } else {
        elements.emptyStateView.classList.add('hidden');
        
        // Render cards
        filtered.forEach(todo => {
            const item = document.createElement('li');
            item.className = `todo-item priority-${todo.priority} ${todo.completed ? 'completed' : ''}`;
            item.dataset.id = todo.id;
            
            // Format dates
            let dateBadgeHTML = '';
            if (todo.dueDate) {
                const dueDateObj = new Date(todo.dueDate);
                const isOverdue = dueDateObj.getTime() < new Date().getTime() && !todo.completed;
                const formattedDate = dueDateObj.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + 
                                     dueDateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                dateBadgeHTML = `
                    <span class="badge badge-due ${isOverdue ? 'overdue' : ''}">
                        <i data-lucide="calendar"></i> ${formattedDate}
                    </span>
                `;
            }

            // Alarm badge
            const alarmBadgeHTML = (todo.reminder && !todo.completed) ? `
                <span class="badge badge-alarm">
                    <i data-lucide="bell"></i> Alarm Set
                </span>
            ` : '';

            item.innerHTML = `
                <button class="todo-checkbox-btn" title="Toggle status" aria-label="Mark completed">
                    <i data-lucide="check"></i>
                </button>
                <div class="todo-details-panel">
                    <span class="task-title-text">${escapeHTML(todo.title)}</span>
                    ${todo.description ? `<p class="task-desc-text">${escapeHTML(todo.description)}</p>` : ''}
                    <div class="task-meta-row">
                        <span class="badge badge-category"><i data-lucide="tag"></i> ${escapeHTML(todo.category)}</span>
                        ${dateBadgeHTML}
                        ${alarmBadgeHTML}
                    </div>
                </div>
                <div class="todo-actions-panel">
                    <button class="task-action-btn delete-btn" title="Delete Task" aria-label="Delete">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            `;
            
            // Register event actions internally for each item
            item.querySelector('.todo-checkbox-btn').addEventListener('click', () => toggleTodoStatus(todo.id, !todo.completed));
            item.querySelector('.delete-btn').addEventListener('click', () => deleteTodoItem(todo.id, item));
            
            container.appendChild(item);
        });
        
        lucide.createIcons({ attrs: { class: 'icon-inline' } });
    }
    
    // Header status counts
    const activeCount = state.todos.filter(t => !t.completed).length;
    elements.totalTasksPill.textContent = `${activeCount} active`;
}

function renderStats() {
    const total = state.todos.length;
    const completed = state.todos.filter(t => t.completed).length;
    const active = total - completed;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    
    elements.statTotal.textContent = total;
    elements.statPending.textContent = active;
    elements.statCompleted.textContent = completed;
    elements.statRate.textContent = `${rate}%`;
}

function renderAlarmList() {
    const container = elements.alarmListContainer;
    container.innerHTML = '';
    
    const now = new Date().getTime();
    const futureAlarms = state.todos.filter(todo => 
        !todo.completed && 
        todo.reminder && 
        todo.dueDate && 
        new Date(todo.dueDate).getTime() > now
    ).sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

    if (futureAlarms.length === 0) {
        elements.emptyAlarmsView.classList.remove('hidden');
    } else {
        elements.emptyAlarmsView.classList.add('hidden');
        
        futureAlarms.forEach(todo => {
            const dueDate = new Date(todo.dueDate);
            const formattedTime = dueDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
            const formattedDate = dueDate.toLocaleDateString([], { month: 'short', day: 'numeric' });
            
            // Calculate relative simple time countdown
            const deltaMs = dueDate.getTime() - now;
            let relativeText = '';
            const deltaMinutes = Math.round(deltaMs / 60000);
            
            if (deltaMinutes < 60) {
                relativeText = `In ${deltaMinutes}m`;
            } else {
                const deltaHours = Math.round(deltaMinutes / 60);
                if (deltaHours < 24) {
                    relativeText = `In ${deltaHours}h`;
                } else {
                    relativeText = `${formattedDate}`;
                }
            }

            const item = document.createElement('li');
            item.className = 'alarm-list-item';
            item.innerHTML = `
                <div class="alarm-item-info">
                    <span class="alarm-item-title">${escapeHTML(todo.title)}</span>
                    <span class="alarm-item-time">
                        <i data-lucide="clock"></i> ${formattedDate} @ ${formattedTime}
                    </span>
                </div>
                <span class="alarm-countdown-badge">${relativeText}</span>
            `;
            container.appendChild(item);
        });
        
        lucide.createIcons({ attrs: { class: 'icon-inline' } });
    }
}

function repopulateCategorySelectors() {
    // 1. New Task category selection
    const formSelect = elements.taskCategory;
    const currentFormVal = formSelect.value;
    
    formSelect.innerHTML = '';
    state.categories.forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = getCategoryEmoji(cat) + ' ' + cat;
        formSelect.appendChild(option);
    });
    // Add custom selection node
    const customOption = document.createElement('option');
    customOption.value = 'Custom';
    customOption.textContent = '➕ Custom Category';
    formSelect.appendChild(customOption);
    
    if (state.categories.includes(currentFormVal)) {
        formSelect.value = currentFormVal;
    }

    // 2. Filter Category dropdown selection
    const filterSelect = elements.filterCategorySelect;
    const currentFilterVal = filterSelect.value;
    
    filterSelect.innerHTML = '<option value="All">All Categories</option>';
    state.categories.forEach(cat => {
        const option = document.createElement('option');
        option.value = cat;
        option.textContent = cat;
        filterSelect.appendChild(option);
    });
    
    if (state.categories.includes(currentFilterVal) || currentFilterVal === 'All') {
        filterSelect.value = currentFilterVal;
    }
}

function updateConnectionStatusUI() {
    const badge = elements.supabaseStatusBadge;
    const label = badge.querySelector('.status-label');
    
    if (window.db.isSyncActive()) {
        badge.className = 'sync-badge online';
        label.textContent = 'Supabase Sync';
    } else {
        badge.className = 'sync-badge offline';
        label.textContent = 'Local Mode';
    }
}

/* =========================================================================
   MUTATION OPERATIONS
   ========================================================================= */
async function toggleTodoStatus(id, completed) {
    const success = await window.db.updateTodo(id, { completed: completed });
    if (success) {
        showToast(completed ? "Task marked completed! 🎉" : "Task marked active.", "success");
        await reloadTodos();
    } else {
        showToast("Error updating task status.", "error");
    }
}

async function deleteTodoItem(id, listNode) {
    // 1. Animation Out Trigger
    listNode.classList.add('deleting');
    
    // Wait for keyframe exit animation to finish (300ms)
    setTimeout(async () => {
        const success = await window.db.deleteTodo(id);
        if (success) {
            showToast("Task deleted successfully.", "info");
            await reloadTodos();
        } else {
            showToast("Error deleting task.", "error");
            await reloadTodos(); // restore UI
        }
    }, 280);
}

/* =========================================================================
   ANALYTICS (CHART.JS)
   ========================================================================= */
function initializeChart() {
    const ctx = document.getElementById('progress-chart').getContext('2d');
    
    // Gradient fill below line
    const gradient = ctx.createLinearGradient(0, 0, 0, 180);
    gradient.addColorStop(0, 'rgba(6, 182, 212, 0.4)');
    gradient.addColorStop(1, 'rgba(6, 182, 212, 0)');

    state.chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: [], // Populated dynamically
            datasets: [{
                label: 'Completed Tasks',
                data: [], // Populated dynamically
                borderColor: '#06B6D4',
                borderWidth: 3,
                backgroundColor: gradient,
                fill: true,
                tension: 0.35,
                pointBackgroundColor: '#070913',
                pointBorderColor: '#06B6D4',
                pointBorderWidth: 2,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: '#0D1126',
                    titleColor: '#F1F3FA',
                    bodyColor: '#8E98B0',
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1,
                    padding: 10,
                    cornerRadius: 8,
                    displayColors: false
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255, 255, 255, 0.03)' },
                    ticks: { color: '#8E98B0', font: { family: 'Outfit', size: 10 } }
                },
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.03)' },
                    ticks: { color: '#8E98B0', font: { family: 'Outfit', size: 10 }, stepSize: 1, precision: 0 },
                    min: 0
                }
            }
        }
    });
}

function updateChart() {
    if (!state.chart) return;
    
    // Get last 7 days names (e.g. "Mon", "Tue")
    const dates = [];
    const dateLabels = [];
    for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        dates.push(d);
        dateLabels.push(d.toLocaleDateString([], { weekday: 'short' }));
    }
    
    // Map tasks completed per day
    const completionCounts = Array(7).fill(0);
    
    state.todos.forEach(todo => {
        if (todo.completed && todo.completedAt) {
            const completedDate = new Date(todo.completedAt);
            
            // Match with one of the past 7 days
            dates.forEach((dateObj, idx) => {
                if (completedDate.getFullYear() === dateObj.getFullYear() &&
                    completedDate.getMonth() === dateObj.getMonth() &&
                    completedDate.getDate() === dateObj.getDate()) {
                    completionCounts[idx]++;
                }
            });
        }
    });
    
    state.chart.data.labels = dateLabels;
    state.chart.data.datasets[0].data = completionCounts;
    
    // Set chart max limit dynamically to look good
    const maxVal = Math.max(...completionCounts);
    state.chart.options.scales.y.suggestedMax = maxVal + 1;
    
    state.chart.update();
}

/* =========================================================================
   EVENT HANDLERS & MODALS
   ========================================================================= */
function setupEventListeners() {
    // 1. Task submission form
    elements.todoForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const title = elements.taskTitle.value.trim();
        const description = elements.taskDesc.value.trim();
        let category = elements.taskCategory.value;
        const priority = document.querySelector('input[name="task-priority"]:checked').value;
        const dueDateVal = elements.taskDue.value;
        const reminder = elements.taskReminder.checked;
        
        if (category === 'Custom') {
            category = elements.customCategoryInput.value.trim();
            if (!category) {
                showToast("Custom category cannot be empty.", "error");
                return;
            }
        }

        const newTodo = {
            id: generateUUID(),
            title: title,
            description: description,
            category: category,
            priority: priority,
            completed: false,
            dueDate: dueDateVal ? new Date(dueDateVal).toISOString() : null,
            reminder: reminder,
            createdAt: new Date().toISOString(),
            completedAt: null
        };
        
        const success = await window.db.insertTodo(newTodo);
        if (success) {
            showToast("Task scheduled successfully! 🚀", "success");
            elements.todoForm.reset();
            elements.customCategoryInput.classList.add('hidden-input', 'hide');
            await reloadTodos();
        } else {
            showToast("Failed to schedule task.", "error");
        }
    });
    
    // 2. Custom Category Input toggle
    elements.taskCategory.addEventListener('change', (e) => {
        if (e.target.value === 'Custom') {
            elements.customCategoryInput.classList.remove('hidden-input', 'hide');
            elements.customCategoryInput.focus();
        } else {
            elements.customCategoryInput.classList.add('hidden-input', 'hide');
        }
    });
    
    // 3. Filters
    elements.searchTasks.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderTodoList();
    });
    elements.filterCategorySelect.addEventListener('change', (e) => {
        state.currentCategoryFilter = e.target.value;
        renderTodoList();
    });
    elements.filterPrioritySelect.addEventListener('change', (e) => {
        state.currentPriorityFilter = e.target.value;
        renderTodoList();
    });
    
    // 4. Status Filter Tabs
    elements.statusTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            elements.statusTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            state.currentStatusFilter = tab.dataset.status;
            renderTodoList();
        });
    });
    
    // 5. Settings Modal Trigger
    elements.openSettingsBtn.addEventListener('click', () => {
        // Load current config
        elements.dbUrl.value = localStorage.getItem('supabase_url') || '';
        elements.dbAnonKey.value = localStorage.getItem('supabase_anon_key') || '';
        
        elements.settingsConnStatus.className = 'settings-status-indicator';
        if (window.db.isSyncActive()) {
            elements.settingsConnStatus.classList.add('connected');
            elements.settingsConnText.textContent = "Currently synced with database.";
        } else {
            elements.settingsConnText.textContent = "Not connected. Running in Local Storage Mode.";
        }
        
        elements.settingsModal.classList.remove('hidden');
    });
    
    elements.closeSettingsModalBtn.addEventListener('click', () => {
        elements.settingsModal.classList.add('hidden');
    });

    elements.toggleAnonKeyBtn.addEventListener('click', () => {
        const type = elements.dbAnonKey.getAttribute('type') === 'password' ? 'text' : 'password';
        elements.dbAnonKey.setAttribute('type', type);
        elements.keyEyeIcon.setAttribute('data-lucide', type === 'password' ? 'eye' : 'eye-off');
        lucide.createIcons();
    });
    
    // 6. Supabase Credentials Submit
    elements.settingsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const url = elements.dbUrl.value.trim();
        const key = elements.dbAnonKey.value.trim();
        
        elements.settingsConnStatus.className = 'settings-status-indicator';
        elements.settingsConnText.textContent = "Connecting to Supabase...";
        
        const success = await window.db.saveCredentials(url, key);
        if (success.success) {
            showToast("Supabase connected successfully!", "success");
            elements.settingsConnStatus.classList.add('connected');
            elements.settingsConnText.textContent = "Connected and active.";
            
            // Sync current offline LocalStorage tasks into Cloud Supabase
            try {
                const local = window.db.getLocalTodos();
                if (local.length > 0) {
                    elements.settingsConnText.textContent = "Synchronizing database...";
                    await window.db.syncLocalToSupabase(local);
                    showToast("Synchronized offline tasks with Supabase!", "success");
                }
            } catch (err) {
                showToast("Synchronization error, please reload page.", "error");
            }
            
            updateConnectionStatusUI();
            await reloadTodos();
            
            // Close settings modal after delay
            setTimeout(() => {
                elements.settingsModal.classList.add('hidden');
            }, 1000);
        } else {
            showToast("Failed to connect: Check credentials.", "error");
            elements.settingsConnStatus.classList.add('error');
            elements.settingsConnText.textContent = `Error: ${success.error}`;
        }
    });
    
    // Disconnect Supabase
    elements.clearCredentialsBtn.addEventListener('click', () => {
        window.db.clearCredentials();
        elements.dbUrl.value = '';
        elements.dbAnonKey.value = '';
        
        elements.settingsConnStatus.className = 'settings-status-indicator';
        elements.settingsConnText.textContent = "Disconnected. Running in Local Storage Mode.";
        
        updateConnectionStatusUI();
        reloadTodos();
        showToast("Switched to offline Local Mode.", "info");
    });
    
    // 7. System Reset Confirmation Trigger
    elements.systemResetBtn.addEventListener('click', () => {
        elements.resetConfirmModal.classList.remove('hidden');
    });
    
    elements.cancelResetWipeBtn.addEventListener('click', () => {
        elements.resetConfirmModal.classList.add('hidden');
    });
    
    elements.confirmResetWipeBtn.addEventListener('click', async () => {
        elements.resetConfirmModal.classList.add('hidden');
        const success = await window.db.resetAllTodos();
        if (success) {
            showToast("Database and local storage wiped successfully! 🧹", "success");
            await reloadTodos();
        } else {
            showToast("Error resetting database.", "error");
        }
    });

    // Close Modals on Outer Overlay Click
    window.addEventListener('click', (e) => {
        if (e.target === elements.settingsModal) {
            elements.settingsModal.classList.add('hidden');
        }
        if (e.target === elements.resetConfirmModal) {
            elements.resetConfirmModal.classList.add('hidden');
        }
    });
    
    // 8. Alarm Ringing Action triggers
    elements.alarmDismissBtn.addEventListener('click', async () => {
        if (state.activeRingingTodo) {
            const id = state.activeRingingTodo.id;
            state.alarmSynth.stop();
            elements.alarmTriggerModal.classList.add('hidden');
            state.activeRingingTodo = null;
            
            // Mark task as completed
            await toggleTodoStatus(id, true);
        }
    });
    
    elements.alarmSnoozeBtn.addEventListener('click', async () => {
        if (state.activeRingingTodo) {
            const id = state.activeRingingTodo.id;
            state.alarmSynth.stop();
            elements.alarmTriggerModal.classList.add('hidden');
            
            // Postpone due date by 5 minutes
            const newDue = new Date(new Date().getTime() + (5 * 60 * 1000)).toISOString();
            state.activeRingingTodo = null;
            
            const success = await window.db.updateTodo(id, { dueDate: newDue });
            if (success) {
                showToast("Alarm snoozed for 5 minutes.", "info");
                await reloadTodos();
            } else {
                showToast("Error snoozing alarm.", "error");
            }
        }
    });
}

/* =========================================================================
   UTILITIES
   ========================================================================= */
function generateUUID() {
    // Generates a cryptographically secure UUID version 4
    if (window.crypto && window.crypto.randomUUID) {
        return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function escapeHTML(str) {
    if (!str) return '';
    return str.replace(/[&<>'"]/g, 
        tag => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            "'": '&#39;',
            '"': '&quot;'
        }[tag] || tag)
    );
}

function getCategoryEmoji(cat) {
    const emojis = {
        'Work': '💼',
        'Personal': '👤',
        'Health': '🍏',
        'Finance': '💳',
        'Shopping': '🛒'
    };
    return emojis[cat] || '🏷️';
}

// Toast Alert System
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let iconName = 'info';
    if (type === 'success') iconName = 'check-circle';
    if (type === 'error') iconName = 'alert-circle';
    
    toast.innerHTML = `
        <i data-lucide="${iconName}" class="toast-icon"></i>
        <div class="toast-content">${message}</div>
        <button class="toast-close" aria-label="Close message">
            <i data-lucide="x"></i>
        </button>
    `;
    
    elements.toastContainer.appendChild(toast);
    lucide.createIcons({ attrs: { class: 'icon-inline' } });
    
    const closeToast = () => {
        toast.classList.add('removing');
        toast.addEventListener('animationend', () => {
            toast.remove();
        });
    };
    
    toast.querySelector('.toast-close').addEventListener('click', closeToast);
    
    // Auto clear after 4 seconds
    setTimeout(() => {
        if (toast.parentNode) {
            closeToast();
        }
    }, 4000);
}
