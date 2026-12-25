/**
 * Admin Actions Module
 * OAuth2-protected infrastructure management actions
 * Requires GitHub authentication to perform admin operations
 */

import { showNotification } from './notification';
import { getDataMode } from './data-loader';

// API Base URLs
const API_BASE = 'https://api.diegonmarcos.com/flask/api';
const RUST_API = 'https://api.diegonmarcos.com/api';

// Sign-in is the fleet auth broker's (src/fleet-session.js): no OAuth of our own, no token in the page.
type FleetUser = { login: string; avatar_url: string };
declare global {
    interface Window {
        fleetSession: {
            user: FleetUser | null;
            load(): Promise<FleetUser | null>;
            login(): void;
            logout(): void;
            backend(probeUrl: string): Promise<string | null>;
        };
    }
}

const BACKEND_PROBES: Record<string, string> = {
    [API_BASE]: `${API_BASE}/health`,
    [RUST_API]: `${RUST_API}/health/declared`
};

/**
 * Check if user is authenticated
 */
export function isAuthenticated(): boolean {
    return !!getCurrentUser();
}

/**
 * Get current user info
 */
export function getCurrentUser(): FleetUser | null {
    return window.fleetSession?.user ?? null;
}

/**
 * Check if user is authorized: the broker only answers for an identity on the fleet's owner allowlist
 */
export function isAuthorized(): boolean {
    return isAuthenticated();
}

/**
 * Sign in through the auth broker
 */
export function initiateLogin(): void {
    window.fleetSession.login();
}

/**
 * Sign out through the auth broker
 */
export function logout(): void {
    window.fleetSession.logout();
}

/**
 * Make authenticated API request
 */
async function apiRequest(endpoint: string, options: RequestInit = {}, base: string = API_BASE): Promise<Response> {
    if (!isAuthorized()) {
        console.error('[AdminActions] apiRequest: not signed in');
        throw new Error('Not authenticated');
    }
    const unavailable = await window.fleetSession.backend(BACKEND_PROBES[base]);
    if (unavailable) {
        throw new Error(unavailable);
    }

    const url = `${base}${endpoint}`;
    console.log(`[AdminActions] apiRequest: ${options.method || 'GET'} ${url}`);

    const headers = {
        'Content-Type': 'application/json',
        ...options.headers
    };

    const response = await fetch(url, {
        ...options,
        credentials: 'include',
        headers
    });
    console.log(`[AdminActions] apiRequest response: ${response.status} ${response.statusText}`);
    return response;
}

/**
 * Container actions
 */
export async function stopContainer(vmId: string, container: string): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot stop containers in Local mode. Switch to API mode.');
        return false;
    }

    try {
        showNotification(`Stopping ${container}...`);
        const response = await apiRequest(`/vms/${vmId}/containers/${container}/stop`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            showNotification(`Container ${container} stopped`);
            document.dispatchEvent(new CustomEvent('container-state-changed', { detail: { vmId, container, state: 'stopped' } }));
            return true;
        } else {
            showNotification(data.error || 'Failed to stop container');
            return false;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    }
}

export async function startContainer(vmId: string, container: string): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot start containers in Local mode. Switch to API mode.');
        return false;
    }

    try {
        showNotification(`Starting ${container}...`);
        const response = await apiRequest(`/vms/${vmId}/containers/${container}/start`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            showNotification(`Container ${container} started`);
            document.dispatchEvent(new CustomEvent('container-state-changed', { detail: { vmId, container, state: 'running' } }));
            return true;
        } else {
            showNotification(data.error || 'Failed to start container');
            return false;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    }
}

export async function restartContainer(vmId: string, container: string): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot restart containers in Local mode. Switch to API mode.');
        return false;
    }

    try {
        showNotification(`Restarting ${container}...`);
        const response = await apiRequest(`/vms/${vmId}/containers/${container}/restart`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            showNotification(`Container ${container} restarted`);
            document.dispatchEvent(new CustomEvent('container-state-changed', { detail: { vmId, container, state: 'running' } }));
            return true;
        } else {
            showNotification(data.error || 'Failed to restart container');
            return false;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    }
}

export async function updateContainer(vmId: string, container: string): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot update containers in Local mode. Switch to API mode.');
        return false;
    }

    try {
        showNotification(`Updating ${container}... (pulling new image)`);
        const response = await apiRequest(`/vms/${vmId}/containers/${container}/update`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            showNotification(`Container ${container} updated`);
            return true;
        } else {
            showNotification(data.error || 'Failed to update container');
            return false;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    }
}

/**
 * Get container logs
 */
export async function getContainerLogs(vmId: string, container: string, lines: number = 100): Promise<string | null> {
    try {
        // Logs endpoint doesn't require auth
        const response = await fetch(`${API_BASE}/admin/vms/${vmId}/containers/${container}/logs?lines=${lines}`, { credentials: 'include' });
        const data = await response.json();

        if (response.ok) {
            return data.logs;
        } else {
            showNotification(data.error || 'Failed to get logs');
            return null;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return null;
    }
}

/**
 * Service deployment
 */
export async function deployService(serviceId: string): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot deploy in Local mode. Switch to API mode.');
        return false;
    }

    try {
        showNotification(`Deploying ${serviceId}...`);
        const response = await apiRequest(`/service/${serviceId}/deploy`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            showNotification(`Service ${serviceId} deployment started`);
            return true;
        } else {
            showNotification(data.error || 'Failed to deploy service');
            return false;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    }
}

/**
 * VM backup
 */
export async function backupVM(vmId: string): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot backup in Local mode. Switch to API mode.');
        return false;
    }

    try {
        showNotification(`Starting backup for ${vmId}...`);
        const response = await apiRequest(`/vm/${vmId}/backup`, { method: 'POST' });
        const data = await response.json();

        if (response.ok) {
            showNotification(`Backup completed: ${data.backup_dir}`);
            return true;
        } else {
            showNotification(data.error || 'Failed to backup');
            return false;
        }
    } catch (error) {
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    }
}

/**
 * Show logs modal
 */
export function showLogsModal(vmId: string, container: string): void {
    const overlay = document.createElement('div');
    overlay.className = 'ssh-modal-overlay logs-modal-overlay';
    overlay.innerHTML = `
        <div class="ssh-modal logs-modal">
            <h3>Logs: ${container}</h3>
            <div class="logs-controls">
                <select id="logs-lines">
                    <option value="50">50 lines</option>
                    <option value="100" selected>100 lines</option>
                    <option value="200">200 lines</option>
                    <option value="500">500 lines</option>
                </select>
                <button class="refresh-logs-btn" data-action="refresh">Refresh</button>
            </div>
            <pre class="logs-content">Loading...</pre>
            <button class="close-modal-btn" data-action="close">Close</button>
        </div>
    `;

    const logsContent = overlay.querySelector('.logs-content') as HTMLPreElement;
    const linesSelect = overlay.querySelector('#logs-lines') as HTMLSelectElement;

    const loadLogs = async () => {
        logsContent.textContent = 'Loading...';
        const logs = await getContainerLogs(vmId, container, parseInt(linesSelect.value));
        logsContent.textContent = logs || 'No logs available';
    };

    overlay.addEventListener('click', (e) => {
        const action = (e.target as HTMLElement).dataset.action;
        if (e.target === overlay || action === 'close') {
            overlay.remove();
        } else if (action === 'refresh') {
            loadLogs();
        }
    });

    linesSelect.addEventListener('change', loadLogs);

    document.body.appendChild(overlay);
    loadLogs();
}

/**
 * Create admin action buttons for a container
 */
export function createContainerAdminButtons(vmId: string, container: string): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.className = 'admin-actions';
    wrapper.dataset.vmId = vmId;
    wrapper.dataset.container = container;

    if (!isAuthorized()) {
        wrapper.classList.add('disabled');
    }

    wrapper.innerHTML = `
        <button class="admin-btn btn-logs" data-action="logs" title="View Logs">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        </button>
        <button class="admin-btn btn-restart" data-action="restart" title="Restart Container">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
        </button>
        <button class="admin-btn btn-stop" data-action="stop" title="Stop Container">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12"/></svg>
        </button>
        <button class="admin-btn btn-start" data-action="start" title="Start Container">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        </button>
        <button class="admin-btn btn-update" data-action="update" title="Update Container">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </button>
    `;

    wrapper.addEventListener('click', async (e) => {
        e.stopPropagation();
        const btn = (e.target as HTMLElement).closest('.admin-btn') as HTMLButtonElement;
        if (!btn) return;

        const action = btn.dataset.action;

        if (!isAuthorized() && action !== 'logs') {
            showNotification('Login required for admin actions');
            initiateLogin();
            return;
        }

        switch (action) {
            case 'logs':
                showLogsModal(vmId, container);
                break;
            case 'restart':
                await restartContainer(vmId, container);
                break;
            case 'stop':
                await stopContainer(vmId, container);
                break;
            case 'start':
                await startContainer(vmId, container);
                break;
            case 'update':
                await updateContainer(vmId, container);
                break;
        }
    });

    return wrapper;
}

/**
 * Create login/logout button
 */
export function createAuthButton(): HTMLElement {
    const btn = document.createElement('button');
    btn.className = 'auth-btn';

    const updateButton = () => {
        const user = getCurrentUser();
        if (user) {
            btn.innerHTML = `
                <img src="${user.avatar_url}" alt="${user.login}" class="auth-avatar">
                <span>${user.login}</span>
            `;
            btn.classList.add('authenticated');
            btn.title = 'Click to logout';
        } else {
            btn.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                    <polyline points="16 17 21 12 16 7"/>
                    <line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
                <span>Login</span>
            `;
            btn.classList.remove('authenticated');
            btn.title = 'Login with GitHub to enable admin actions';
        }
    };

    btn.addEventListener('click', () => {
        if (isAuthenticated()) {
            logout();
        } else {
            initiateLogin();
        }
    });

    document.addEventListener('auth-changed', updateButton);
    updateButton();

    return btn;
}

/**
 * Update admin buttons visibility based on auth state
 */
export function updateAdminButtonsState(): void {
    const authorized = isAuthorized();
    document.querySelectorAll('.admin-actions').forEach(el => {
        if (authorized) {
            el.classList.remove('disabled');
        } else {
            el.classList.add('disabled');
        }
    });
}

/**
 * Initialize admin module
 */
export function initAdminActions(): void {
    // Listen for auth changes
    document.addEventListener('auth-changed', updateAdminButtonsState);

    // Initial state
    updateAdminButtonsState();

    // Initialize Flex server controls
    initFlexServerControls();

    window.fleetSession?.load().then(async () => {
        document.dispatchEvent(new CustomEvent('auth-changed'));
        console.log('[AdminActions] Initialized, authorized:', isAuthorized());
        await applyBackendState();
    });
}

/**
 * Flex controls show their real state: disabled, with the reason, while no backend answers
 */
async function applyBackendState(): Promise<void> {
    const buttons = ['flex-start', 'flex-stop', 'flex-reset']
        .map(id => document.getElementById(id) as HTMLButtonElement | null)
        .filter((b): b is HTMLButtonElement => !!b);
    if (!buttons.length) return;
    const unavailable = await window.fleetSession.backend(BACKEND_PROBES[RUST_API]);
    if (!unavailable) return;
    buttons.forEach(b => {
        b.disabled = true;
        b.title = unavailable;
    });
    updateFlexIndicator('unknown', unavailable);
}

// ============================================
// FLEX SERVER VM CONTROL
// ============================================

const FLEX_VM_LABEL = 'oci-flex';
let FLEX_VM_ID: string | null = null;

/**
 * Discover Flex VM ID from Rust health/all endpoint
 */
async function discoverFlexVmId(): Promise<string | null> {
    if (FLEX_VM_ID) {
        console.log(`[AdminActions] discoverFlexVmId() cached: ${FLEX_VM_ID}`);
        return FLEX_VM_ID;
    }
    try {
        const url = `${RUST_API}/health/declared`;
        console.log(`[AdminActions] discoverFlexVmId() fetching: ${url}`);
        const response = await fetch(url, {
            signal: AbortSignal.timeout(5000)
        });
        console.log(`[AdminActions] discoverFlexVmId() response: ${response.status}`);
        if (!response.ok) return null;
        const data = await response.json();
        console.log(`[AdminActions] discoverFlexVmId() VMs:`, Object.keys(data.vms || {}));
        for (const [id, vm] of Object.entries(data.vms || {})) {
            if ((vm as any).label === FLEX_VM_LABEL) {
                FLEX_VM_ID = id;
                console.log(`[AdminActions] Flex VM discovered: ${id}`);
                return id;
            }
        }
        console.warn(`[AdminActions] No VM with label '${FLEX_VM_LABEL}' found`);
    } catch (error) {
        console.error(`[AdminActions] discoverFlexVmId() error:`, error);
    }
    return null;
}

type FlexServerStatus = 'online' | 'offline' | 'starting' | 'stopping' | 'unknown';

/**
 * Update the Flex server status indicator
 */
function updateFlexIndicator(status: FlexServerStatus, title?: string): void {
    const indicator = document.getElementById('flex-status-indicator');
    if (!indicator) return;

    indicator.className = 'flex-server-indicator ' + status;
    indicator.title = title || `Flex Server: ${status}`;
}

/**
 * Set loading state on Flex buttons
 */
function setFlexButtonLoading(buttonId: string, loading: boolean): void {
    const btn = document.getElementById(buttonId) as HTMLButtonElement;
    if (!btn) return;

    if (loading) {
        btn.classList.add('loading');
        btn.disabled = true;
    } else {
        btn.classList.remove('loading');
        btn.disabled = false;
    }
}

/**
 * Get Flex server status from API
 */
export async function getFlexServerStatus(): Promise<FlexServerStatus> {
    try {
        const id = await discoverFlexVmId();
        if (!id) {
            console.warn('[AdminActions] getFlexServerStatus(): no VM ID');
            return 'unknown';
        }
        const url = `${RUST_API}/health/status/${id}`;
        console.log(`[AdminActions] getFlexServerStatus() fetching: ${url}`);
        const response = await fetch(url);
        console.log(`[AdminActions] getFlexServerStatus() response: ${response.status}`);
        if (!response.ok) {
            return 'unknown';
        }
        const data = await response.json();
        console.log(`[AdminActions] getFlexServerStatus() data:`, data);

        // Map Rust API response to status
        let status: FlexServerStatus;
        if (data.health === 'online' || data.ping === true) {
            status = 'online';
        } else if (data.provider_state === 'STOPPED' || data.provider_state === 'TERMINATED') {
            status = 'offline';
        } else if (data.provider_state === 'STARTING') {
            status = 'starting';
        } else if (data.provider_state === 'STOPPING') {
            status = 'stopping';
        } else {
            status = 'offline';
        }
        console.log(`[AdminActions] Flex status: ${status}`);
        return status;
    } catch (error) {
        console.error('[AdminActions] getFlexServerStatus() error:', error);
        return 'unknown';
    }
}

/**
 * Start the Flex server
 */
export async function startFlexServer(): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot control VMs in Local mode. Switch to API mode.');
        return false;
    }

    if (!isAuthorized()) {
        showNotification('Login required to control Flex server');
        initiateLogin();
        return false;
    }

    try {
        const id = await discoverFlexVmId();
        if (!id) { showNotification('Could not discover Flex VM'); return false; }
        setFlexButtonLoading('flex-start', true);
        updateFlexIndicator('starting', 'Starting Flex Server...');
        showNotification('Starting Flex Server...');

        const response = await apiRequest(`/vms/${id}/start`, { method: 'POST' }, RUST_API);
        const data = await response.json();

        if (response.ok) {
            showNotification(data.message || 'Flex Server start initiated');
            // Poll for status updates
            pollFlexStatus();
            return true;
        } else {
            updateFlexIndicator('unknown');
            showNotification(data.error || 'Failed to start Flex Server');
            return false;
        }
    } catch (error) {
        updateFlexIndicator('unknown');
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    } finally {
        setFlexButtonLoading('flex-start', false);
    }
}

/**
 * Stop the Flex server
 */
export async function stopFlexServer(): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot control VMs in Local mode. Switch to API mode.');
        return false;
    }

    if (!isAuthorized()) {
        showNotification('Login required to control Flex server');
        initiateLogin();
        return false;
    }

    try {
        const id = await discoverFlexVmId();
        if (!id) { showNotification('Could not discover Flex VM'); return false; }
        setFlexButtonLoading('flex-stop', true);
        updateFlexIndicator('stopping', 'Stopping Flex Server...');
        showNotification('Stopping Flex Server...');

        const response = await apiRequest(`/vms/${id}/stop`, { method: 'POST' }, RUST_API);
        const data = await response.json();

        if (response.ok) {
            showNotification(data.message || 'Flex Server stop initiated');
            // Poll for status updates
            pollFlexStatus();
            return true;
        } else {
            updateFlexIndicator('unknown');
            showNotification(data.error || 'Failed to stop Flex Server');
            return false;
        }
    } catch (error) {
        updateFlexIndicator('unknown');
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    } finally {
        setFlexButtonLoading('flex-stop', false);
    }
}

/**
 * Force reset the Flex server (hard reset)
 */
export async function resetFlexServer(): Promise<boolean> {
    if (getDataMode() === 'local') {
        showNotification('Cannot control VMs in Local mode. Switch to API mode.');
        return false;
    }

    if (!isAuthorized()) {
        showNotification('Login required to control Flex server');
        initiateLogin();
        return false;
    }

    try {
        const id = await discoverFlexVmId();
        if (!id) { showNotification('Could not discover Flex VM'); return false; }
        setFlexButtonLoading('flex-reset', true);
        updateFlexIndicator('starting', 'Resetting Flex Server...');
        showNotification('Force resetting Flex Server...');

        const response = await apiRequest(`/vms/${id}/reset`, { method: 'POST' }, RUST_API);
        const data = await response.json();

        if (response.ok) {
            showNotification(data.message || 'Flex Server reset initiated');
            // Poll for status updates
            pollFlexStatus();
            return true;
        } else {
            updateFlexIndicator('unknown');
            showNotification(data.error || 'Failed to reset Flex Server');
            return false;
        }
    } catch (error) {
        updateFlexIndicator('unknown');
        showNotification('Error: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return false;
    } finally {
        setFlexButtonLoading('flex-reset', false);
    }
}

/**
 * Poll for Flex server status updates
 */
let flexPollInterval: number | null = null;

function pollFlexStatus(): void {
    // Clear existing poll
    if (flexPollInterval) {
        clearInterval(flexPollInterval);
    }

    let attempts = 0;
    const maxAttempts = 30; // Poll for up to 5 minutes (30 * 10s)

    const poll = async () => {
        attempts++;
        const status = await getFlexServerStatus();
        updateFlexIndicator(status);

        // Stop polling if we've reached a stable state or max attempts
        if (status === 'online' || status === 'offline' || attempts >= maxAttempts) {
            if (flexPollInterval) {
                clearInterval(flexPollInterval);
                flexPollInterval = null;
            }
            if (status === 'online') {
                showNotification('Flex Server is now online');
            } else if (status === 'offline') {
                showNotification('Flex Server is now offline');
            }
        }
    };

    // Start polling every 10 seconds
    flexPollInterval = window.setInterval(poll, 10000);
    // Also check immediately
    poll();
}

/**
 * Initialize Flex server controls
 */
export function initFlexServerControls(): void {
    const startBtn = document.getElementById('flex-start');
    const stopBtn = document.getElementById('flex-stop');
    const resetBtn = document.getElementById('flex-reset');

    console.log(`[AdminActions] initFlexServerControls() buttons: start=${!!startBtn} stop=${!!stopBtn} reset=${!!resetBtn}`);

    if (startBtn) {
        startBtn.addEventListener('click', () => startFlexServer());
    }

    if (stopBtn) {
        stopBtn.addEventListener('click', () => stopFlexServer());
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', () => resetFlexServer());
    }

    // Initial status check
    checkFlexServerStatus();
}

/**
 * Check and display initial Flex server status
 */
async function checkFlexServerStatus(): Promise<void> {
    console.log('[AdminActions] checkFlexServerStatus() starting...');
    updateFlexIndicator('unknown', 'Checking Flex Server status...');
    const status = await getFlexServerStatus();
    console.log(`[AdminActions] checkFlexServerStatus() result: ${status}`);
    updateFlexIndicator(status);
}
