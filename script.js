const API_BASE_URL = 'https://wiki-quiz-backend-zmj7.onrender.com/api';
let currentQuizData = null;
let quizMode = 'test'; // Only test mode supported
let userAnswers = {};
let currentUser = null;
let authToken = null;
let authMode = 'login'; // 'login' or 'signup'

// In-memory session storage for quiz requests (not database)
let sessionQuizzes = [];

// Add quiz to session memory
function addToSessionQuiz(quizData) {
    sessionQuizzes.unshift({
        id: Date.now(),
        title: quizData.title,
        url: quizData.url || 'N/A',
        created_at: new Date().toISOString(),
        is_session: true
    });
}

// Clear session quizzes on logout
function clearSessionQuizzes() {
    sessionQuizzes = [];
}

// Simple request cache to avoid duplicate API calls
const requestCache = new Map();
const CACHE_DURATION = 60000; // 60 seconds

// Debounce helper to limit function calls
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// Cached fetch helper
async function cachedFetch(url, options = {}, cacheKey = null) {
    const key = cacheKey || `${url}:${JSON.stringify(options)}`;
    const cached = requestCache.get(key);
    
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        return cached.data;
    }
    
    const response = await fetch(url, options);
    const data = await response.json();
    
    if (response.ok) {
        requestCache.set(key, { data, timestamp: Date.now() });
    }
    
    return data;
}

// Clear cache for specific key or all cache
function clearCache(key = null) {
    if (key) {
        requestCache.delete(key);
    } else {
        requestCache.clear();
    }
}

// On Load
document.addEventListener('DOMContentLoaded', () => {
    console.log("App ready");
    // Check if user is already logged in
    checkAuthStatus();
    loadHistory();
});

// Check authentication status on page load
function checkAuthStatus() {
    authToken = localStorage.getItem('authToken');
    const savedUser = localStorage.getItem('currentUser');

    if (authToken && savedUser) {
        currentUser = JSON.parse(savedUser);
        updateUIForLoggedInUser();
    }
}

// Update UI to show logged in state
function updateUIForLoggedInUser() {
    document.getElementById('auth-buttons').classList.add('d-none');
    document.getElementById('user-info').classList.remove('d-none');
    document.getElementById('user-name').textContent = currentUser.name;

    if (currentUser.is_guest) {
        document.getElementById('guest-badge').classList.remove('d-none');
    } else {
        document.getElementById('guest-badge').classList.add('d-none');
    }
}

// Update UI to show logged out state
function updateUIForLoggedOutUser() {
    document.getElementById('auth-buttons').classList.remove('d-none');
    document.getElementById('user-info').classList.add('d-none');
    document.getElementById('guest-badge').classList.add('d-none');
}

// Get auth headers for API calls
function getAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
    }
    return headers;
}

// UI Switching
function showTab(tabName) {
    document.querySelectorAll('.tab-pane').forEach(el => el.classList.add('d-none'));
    document.getElementById(tabName + '-tab').classList.remove('d-none');

    document.querySelectorAll('.nav-link').forEach(el => el.classList.remove('active'));
    if (event && event.target) {
        event.target.classList.add('active');
    }

    if (tabName === 'history') {
        loadHistory();
    }
}

function showSection(sectionId) {
    document.getElementById('input-section').classList.add('d-none');
    document.getElementById('results-section').classList.add('d-none');
    document.getElementById('auth-section').classList.add('d-none');

    document.getElementById(sectionId).classList.remove('d-none');
}

function backToInput() {
    showSection('input-section');
    currentQuizData = null;
}

// Auth Handlers
function toggleAuth(type) {
    authMode = type;
    const title = document.getElementById('auth-title');
    const submitBtn = document.getElementById('auth-submit');
    const toggleText = document.getElementById('auth-toggle-text');
    const nameField = document.getElementById('name-field');
    const errorDiv = document.getElementById('auth-error');

    // Clear previous errors
    errorDiv.classList.add('d-none');

    if (type === 'signup') {
        title.innerText = 'Create Account';
        submitBtn.innerText = 'Sign Up';
        toggleText.innerHTML = 'Already have an account? <a href="#" onclick="toggleAuth(\'login\')">Login</a>';
        nameField.style.display = 'block';
        document.getElementById('auth-name').required = true;
    } else {
        title.innerText = 'Welcome Back';
        submitBtn.innerText = 'Login';
        toggleText.innerHTML = 'Don\'t have an account? <a href="#" onclick="toggleAuth(\'signup\')">Sign Up</a>';
        nameField.style.display = 'none';
        document.getElementById('auth-name').required = false;
    }
    showSection('auth-section');
}

async function handleAuthSubmit(event) {
    if (event) event.preventDefault();

    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const name = document.getElementById('auth-name').value.trim();
    const errorDiv = document.getElementById('auth-error');
    const submitBtn = document.getElementById('auth-submit');

    // Clear previous errors
    errorDiv.classList.add('d-none');

    // Disable button during request
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Processing...';

    try {
        let endpoint = authMode === 'signup' ? '/auth/signup' : '/auth/login';
        let body = authMode === 'signup'
            ? { email, password, name }
            : { email, password };

        const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || 'Authentication failed');
        }

        // Save auth data
        authToken = data.token;
        currentUser = data.user;
        localStorage.setItem('authToken', authToken);
        localStorage.setItem('currentUser', JSON.stringify(currentUser));

        // Update UI
        updateUIForLoggedInUser();

        // Clear form
        document.getElementById('auth-form').reset();

        // Go back to main page
        showSection('input-section');
        loadHistory();

    } catch (error) {
        errorDiv.textContent = error.message;
        errorDiv.classList.remove('d-none');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = authMode === 'signup' ? 'Sign Up' : 'Login';
    }
}

async function handleGuestLogin() {
    const errorDiv = document.getElementById('auth-error');
    errorDiv.classList.add('d-none');

    try {
        const response = await fetch(`${API_BASE_URL}/auth/guest`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.detail || 'Failed to create guest session');
        }

        // Save auth data
        authToken = data.token;
        currentUser = data.user;
        localStorage.setItem('authToken', authToken);
        localStorage.setItem('currentUser', JSON.stringify(currentUser));

        // Update UI
        updateUIForLoggedInUser();

        // Go back to main page
        showSection('input-section');
        loadHistory();

    } catch (error) {
        errorDiv.textContent = error.message;
        errorDiv.classList.remove('d-none');
    }
}

async function handleLogout() {
    try {
        await fetch(`${API_BASE_URL}/auth/logout`, {
            method: 'POST',
            headers: getAuthHeaders()
        });
    } catch (error) {
        console.error('Logout error:', error);
    }

    // Clear local storage
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    authToken = null;
    currentUser = null;

    // Clear session quizzes (in-memory)
    clearSessionQuizzes();

    // Update UI
    updateUIForLoggedOutUser();

    // Reload history (will show empty or public)
    loadHistory();
}

// Quiz Functions
async function generateQuiz() {
    const urlInput = document.getElementById('wiki-url');
    const url = urlInput.value.trim();
    const errorDiv = document.getElementById('error-message');
    const spinner = document.getElementById('loading-spinner');

    if (!url) {
        errorDiv.innerText = 'Please enter a Wikipedia URL';
        errorDiv.classList.remove('d-none');
        return;
    }

    if (!url.includes('wikipedia.org/wiki/')) {
        errorDiv.innerText = 'Please enter a valid Wikipedia URL';
        errorDiv.classList.remove('d-none');
        return;
    }

    errorDiv.classList.add('d-none');
    spinner.style.display = 'block';

    try {
        const response = await fetch(`${API_BASE_URL}/generate-quiz`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({ url: url }),
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.detail || 'Failed to generate quiz');
        }

        const data = await response.json();
        currentQuizData = data;
        // Add to session memory
        addToSessionQuiz(data);
        displayQuiz(data);
        showSection('results-section');
    } catch (error) {
        errorDiv.innerText = error.message;
        errorDiv.classList.remove('d-none');
    } finally {
        spinner.style.display = 'none';
    }
}

function cleanTopics(topics) {
    if (!topics || topics.length === 0) return [];

    // Better cleaning for LLM conversational noise
    let cleaned = topics.map(t => {
        let s = t.replace(/\*\*/g, '').replace(/\"/g, '').replace(/\'/g, '');
        const junkPhrases = ["here's a list", "based on the", "related topics", "wikipedia", "article"];

        junkPhrases.forEach(p => {
            if (s.toLowerCase().includes(p) && s.includes(':')) {
                s = s.split(':').pop();
            } else if (s.toLowerCase().includes(p) && s.length < 50) {
                if (s.toLowerCase().trim() === p) s = "";
            }
        });
        return s.trim();
    }).filter(t => t && t.length > 2 && t.length < 100);

    return [...new Set(cleaned)];
}

function displayQuiz(data) {
    const infoContainer = document.getElementById('article-info');
    const topicsContainer = document.getElementById('topics-container');

    // Set Title & Summary (but hide them if you want them only after submit, 
    // though the image shows them as part of the main view)
    infoContainer.innerHTML = `
        <h2 class="fw-bold mb-2 text-primary">${data.title}</h2>
        <div id="after-submit-content" class="d-none">
            <p class="text-secondary" style="font-size: 1.05rem; line-height: 1.7;">${data.summary || 'Summary not available.'}</p>
            <div class="mt-4">
                <h6 class="fw-bold mb-3 text-uppercase small text-muted">Related Topics for Further Reading</h6>
                <div id="topics-inner" class="topics-list"></div>
            </div>
            <hr class="my-4">
        </div>
    `;

    // Clean and Store Topics for later display
    const cleanedTopics = cleanTopics(data.related_topics);
    const topicsHtml = cleanedTopics.map(t =>
        `<a href="https://en.wikipedia.org/wiki/${encodeURIComponent(t)}" target="_blank" class="topic-badge"><i class="bi bi-link-45deg"></i> ${t}</a>`
    ).join('');

    // Save topics to show after submission (Test Mode only)
    window.currentTopicsHtml = topicsHtml;

    // Quiz Questions
    userAnswers = {};
    renderQuestions(data.quiz);
}

function renderQuestions(quiz) {
    const container = document.getElementById('quiz-container');

    let html = quiz.map((q, idx) => `
        <div class="card question-card border-0">
            <div class="card-body">
                <div class="d-flex justify-content-between align-items-center mb-3">
                    <span class="badge bg-light text-primary border px-3 py-2">Question ${idx + 1}</span>
                    <span class="difficulty-${q.difficulty.toLowerCase()}">${q.difficulty.toUpperCase()}</span>
                </div>
                <h5 class="card-title mb-4">${q.question}</h5>
                <div class="options-list">
                    ${q.options.map(opt => `
                        <div class="option-item" onclick="handleOptionClick(${idx}, '${opt.replace(/'/g, "\\'")}')" data-question="${idx}" data-option="${opt.replace(/'/g, "\\'")}">
                            <i class="bi bi-circle me-2"></i> ${opt}
                        </div>
                    `).join('')}
                </div>
                <div id="explanation-${idx}" class="explanation-box d-none">
                    <strong><i class="bi bi-info-circle-fill"></i> Explanation:</strong> ${q.explanation}
                </div>
            </div>
        </div>
    `).join('');

    // Add Submit Button
    html += `
        <div class="text-center mt-4 mb-5">
            <button class="btn btn-primary btn-lg w-100" id="submit-quiz-btn" onclick="submitFullQuiz()">
                <i class="bi bi-check2-circle"></i> Submit Quiz
            </button>
        </div>
    `;

    container.innerHTML = html;
}

function handleOptionClick(qIdx, selectedOpt) {
    // Test Mode: Just select it
    userAnswers[qIdx] = selectedOpt;
    const optionEls = document.querySelectorAll(`[data-question="${qIdx}"]`);
    optionEls.forEach(el => {
        el.classList.remove('selected');
        if (el.getAttribute('data-option') === selectedOpt) {
            el.classList.add('selected');
        }
    });
}

// Quiz mode is always 'test' - no mode switching needed

async function submitFullQuiz() {
    if (!currentQuizData || !currentQuizData.quiz) return;

    const total = currentQuizData.quiz.length;
    const answers = Array.from({ length: total }, (_, idx) => userAnswers[idx]);

    if (answers.some(ans => !ans)) {
        alert('Please answer all questions before submitting.');
        return;
    }

    let score = 0;
    currentQuizData.quiz.forEach((q, idx) => {
        const correct = q.answer;
        const userAns = userAnswers[idx];

        const optionEls = document.querySelectorAll(`[data-question="${idx}"]`);
        optionEls.forEach(el => {
            const optVal = el.getAttribute('data-option');
            el.style.pointerEvents = 'none';
            const icon = el.querySelector('i');

            if (optVal === correct) {
                el.classList.add('correct');
                icon.className = 'bi bi-check-circle-fill me-2';
            } else if (optVal === userAns) {
                el.classList.add('incorrect');
                icon.className = 'bi bi-x-circle-fill me-2';
            }
        });

        document.getElementById(`explanation-${idx}`).classList.remove('d-none');
        if (userAns === correct) score++;
    });

    // Ensure we have auth (fallback to guest if needed)
    if (!authToken) {
        try {
            const response = await fetch(`${API_BASE_URL}/auth/guest`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            const data = await response.json();
            if (response.ok) {
                authToken = data.token;
                currentUser = data.user;
                localStorage.setItem('authToken', authToken);
                localStorage.setItem('currentUser', JSON.stringify(currentUser));
                updateUIForLoggedInUser();
            }
        } catch (e) {
            console.error('Guest auth failed', e);
        }
    }

    // Submit quiz results to backend (persist to Neon)
    if (currentQuizData.id) {
        try {
            await fetch(`${API_BASE_URL}/quizzes/${currentQuizData.id}/submit`, {
                method: 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify({ user_answers: answers })
            });
            clearCache('quizzes-list');
        } catch (e) {
            console.error('Submit quiz error:', e);
        }
    }

    // Show the summary and topics after completion
    const afterSubmit = document.getElementById('after-submit-content');
    if (afterSubmit) {
        afterSubmit.classList.remove('d-none');
        document.getElementById('topics-inner').innerHTML = window.currentTopicsHtml || '';
    }

    const scoreDiv = document.createElement('div');
    scoreDiv.className = 'alert alert-success text-center mb-4 shadow-sm py-4 fade-in';
    scoreDiv.innerHTML = `
        <i class="bi bi-award-fill fs-1 text-warning mb-2"></i>
        <h4 class="fw-bold">Quiz Completed!</h4>
        <h2 class="display-3 fw-bold mb-0">${score} / ${total}</h2>
        <p class="text-muted mt-2">See below for the correct answers and article summary.</p>
    `;

    const container = document.getElementById('quiz-container');
    container.prepend(scoreDiv);
    document.getElementById('submit-quiz-btn').classList.add('d-none');

    // Refresh history/submissions after submit
    loadHistory();

    // Scroll to top of results
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function loadHistory() {
    const list = document.getElementById('history-list');
    const emptyDiv = document.getElementById('history-empty');
    const table = document.getElementById('history-table');

    if (currentUser) {
        loadSubmissions();
    }

    try {
        // Use cached fetch for better performance
        const quizzes = await cachedFetch(
            `${API_BASE_URL}/quizzes`,
            { headers: getAuthHeaders() },
            'quizzes-list'
        );

        // Combine API quizzes with session quizzes
        const allQuizzes = [...sessionQuizzes, ...(quizzes || [])];

        if (allQuizzes.length === 0) {
            list.innerHTML = '';
            if (table) table.classList.add('d-none');
            if (emptyDiv) emptyDiv.classList.remove('d-none');
            return;
        }

        if (table) table.classList.remove('d-none');
        if (emptyDiv) emptyDiv.classList.add('d-none');

        // Use requestAnimationFrame for DOM updates to prevent jank
        requestAnimationFrame(() => {
            const html = allQuizzes.map(q => `
                <tr>
                    <td>
                        <div class="fw-bold text-primary">${q.title}</div>
                        <small class="text-muted text-truncate d-block" style="max-width: 300px;">${q.url || 'N/A'}</small>
                    </td>
                    <td class="text-center text-muted small">
                        ${new Date(q.created_at).toLocaleDateString()}
                    </td>
                    <td class="text-center">
                        <span class="badge ${q.is_session ? 'bg-warning text-dark' : (q.user_id ? 'bg-info' : 'bg-light text-dark border')} small">
                            ${q.is_session ? 'Session' : (q.user_id ? 'Private' : 'Public')}
                        </span>
                    </td>
                    <td class="text-end">
                        <button class="btn btn-sm btn-primary px-3" onclick="viewPastQuiz(${q.id})">
                            <i class="bi bi-play-circle me-1"></i> Start
                        </button>
                    </td>
                </tr>
            `).join('');
            list.innerHTML = html;
        });
    } catch (e) {
        console.error("History load error", e);
    }
}

async function loadSubmissions() {
    const list = document.getElementById('submissions-list');
    const section = document.getElementById('submissions-section');

    if (!list || !section) return;

    try {
        const response = await fetch(`${API_BASE_URL}/me/submissions`, {
            headers: getAuthHeaders()
        });
        const submissions = await response.json();

        if (submissions.length === 0) {
            section.classList.add('d-none');
            return;
        }

        section.classList.remove('d-none');
        list.innerHTML = submissions.map(s => `
            <tr>
                <td>
                    <div class="fw-bold">${s.quiz_title}</div>
                </td>
                <td class="text-center">
                    <span class="fw-bold text-success">${s.score} / ${s.total_questions}</span>
                </td>
                <td class="text-center">
                    <div class="progress" style="height: 6px; width: 80px; margin: 5px auto;">
                        <div class="progress-bar ${s.percentage >= 70 ? 'bg-success' : 'bg-warning'}" 
                             style="width: ${s.percentage}%"></div>
                    </div>
                    <small class="text-muted">${Math.round(s.percentage)}%</small>
                </td>
                <td class="text-center text-muted small">
                    ${new Date(s.submitted_at).toLocaleDateString()}
                </td>
                <td class="text-end">
                    <button class="btn btn-sm btn-outline-secondary" onclick="viewPastQuiz(${s.quiz_id})">
                        <i class="bi bi-arrow-repeat me-1"></i> Retake
                    </button>
                </td>
            </tr>
        `).join('');
    } catch (e) {
        console.error("Submissions load error", e);
    }
}

async function viewPastQuiz(id) {
    // Check if it's a session quiz (timestamp-based id)
    const sessionQuiz = sessionQuizzes.find(q => q.id === id);
    if (sessionQuiz) {
        currentQuizData = sessionQuiz;
        displayQuiz(sessionQuiz);
        showSection('results-section');
        return;
    }

    // Otherwise fetch from API
    try {
        const response = await fetch(`${API_BASE_URL}/quizzes/${id}`, {
            headers: getAuthHeaders()
        });
        const data = await response.json();
        currentQuizData = data;
        displayQuiz(data);
        showSection('results-section');
    } catch (e) {
        alert("Failed to load quiz detail");
    }
}


