// Function to fetch the webhook data from the server

let cachedToken = null; // A global variable to store the token
let tokenPromise = null; // To prevent duplicate fetches
let cachedHooks = []; // Cached hooks for display-name lookups and search
const appEnv = window.APP_ENV;
// Localhost clone: the API and UI are served by the same process, so all /api/*
// calls are same-origin. No central auth, so no Authorization header is required.
const url = window.API_BASE || window.location.origin;

async function fetchContent() {
	const token = await getToken(); // Token is fetched only once

	try {
		const response_hooks = await fetch(url + '/api/hooks', {
			method: 'GET',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
		}); // Backend endpoint
		const response_subscriptions = await fetch(url + '/api/subscriptions', {
			method: 'GET',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
		}); // Backend endpoint
		if (!response_hooks.ok) {
			throw new Error('Failed to fetch hooks');
		}

		if (!response_subscriptions.ok) {
			throw new Error('Failed to fetch hooks');
		}
		const data_hooks = await response_hooks.json();

		if (data_hooks) {
			cachedHooks = data_hooks;
			renderWebhooks(data_hooks); // Pass only the webhook array
		} else {
			throw new Error('Invalid response format');
		}

		const data_subscriptions = await response_subscriptions.json();
		if (data_subscriptions) {
			renderSubscriptions(data_subscriptions);
		} else {
			throw new Error('Invalid response format');
		}
	} catch (error) {
		console.error('Error fetching webhooks:', error);
	}
}

async function getToken() {
	if (cachedToken) {
		// If the token is already cached, return it
		return cachedToken;
	}

	// No central auth in the localhost clone; endpoints are open. The Authorization
	// header sent by callers below is simply ignored by the API.
	cachedToken = 'local';
	return cachedToken;
}

function renderWebhooks(data) {
	const hookDataContainer = document.getElementById('webhook-data');
	hookDataContainer.innerHTML = '';

	data.forEach((hook) => {
		const row = document.createElement('tr');

		const iconCell = document.createElement('td');
		platform_icon(hook, iconCell);
		row.appendChild(iconCell);

		const db_id = document.createElement('td');

		const hook_content = hook.hook_id;
		const hook_short_content =
			hook_content.length > 8
				? hook_content.substring(0, 8) + '...'
				: hook_content;
		db_id.textContent = hook_content;
		row.appendChild(db_id);

		const orgIdCell = document.createElement('td');
		const org_content = hook.organization_id;
		const org_short_content =
			org_content.length > 8
				? org_content.substring(0, 8) + '...'
				: org_content;
		orgIdCell.textContent = org_short_content;
		row.appendChild(orgIdCell);

		const hookUrlCell = document.createElement('td');
		hookUrlCell.classList.add('tooltip-container'); // Add a class for styling

		const truncatedUrl =
			hook.hook.url.length > 30
				? hook.hook.url.substring(0, 30) + '...'
				: hook.hook.url;
		hookUrlCell.textContent = hook.hook.url;

		const tooltip = document.createElement('span');
		tooltip.classList.add('tooltip-text');
		tooltip.textContent = hook.hook.url; // Full URL in tooltip
		hookUrlCell.appendChild(tooltip);
		row.appendChild(hookUrlCell);

		const displayNameCell = document.createElement('td');
		displayNameCell.textContent = hook.hook.display_name;
		row.appendChild(displayNameCell);

		const actionsCell = document.createElement('td');

		const copyHookButton = document.createElement('button');
		copyHookButton.textContent = 'Copy Hook';
		copyHookButton.classList.add('copy-btn');
		copyHookButton.onclick = () => copyToClipboard(hook.hook.url);
		actionsCell.appendChild(copyHookButton);

		const copyMongoIDButton = document.createElement('button');
		copyMongoIDButton.textContent = 'Copy MongoID';
		copyMongoIDButton.classList.add('copy-btn');
		copyMongoIDButton.onclick = () => copyToClipboard(hook.hook_id);
		actionsCell.appendChild(copyMongoIDButton);

		const messageButton = document.createElement('button');
		messageButton.textContent = 'Message';
		messageButton.classList.add('message-btn');
		messageButton.onclick = () => sendTestMessage(hook.hook_id);
		actionsCell.appendChild(messageButton);

		const deleteButton = document.createElement('button');
		deleteButton.textContent = 'Delete';
		deleteButton.classList.add('delete-btn');
		deleteButton.onclick = () => deleteHook(hook.hook_id, hook.hook.display_name);
		actionsCell.appendChild(deleteButton);

		row.appendChild(actionsCell);
		hookDataContainer.appendChild(row);
	});
}

function getHookDisplayName(hookId) {
	const hook = cachedHooks.find((h) => h.hook_id === String(hookId));
	return hook?.hook?.display_name || String(hookId);
}

function renderSubscriptions(subscriptions) {
	const subscriptionContainer = document.getElementById('subscription-data');
	subscriptionContainer.innerHTML = '';

	subscriptions.forEach((subscription) => {
		const row = document.createElement('tr');

		const topicCell = document.createElement('td');
		topicCell.textContent = subscription['topic_filter'];
		row.appendChild(topicCell);

		const hooksCell = document.createElement('td');
		const hookIds = Array.isArray(subscription['hooks'])
			? subscription['hooks']
			: ensureStringList(subscription['hooks']);

		hookIds.forEach((hookId, index) => {
			const displayName = getHookDisplayName(hookId);
			const span = document.createElement('span');
			span.classList.add('tooltip-container');
			span.textContent = displayName;

			const tooltip = document.createElement('span');
			tooltip.classList.add('tooltip-text');
			tooltip.textContent = String(hookId);
			span.appendChild(tooltip);

			hooksCell.appendChild(span);
			if (index < hookIds.length - 1) {
				hooksCell.appendChild(document.createTextNode(', '));
			}
		});
		row.appendChild(hooksCell);

		const actionsCell = document.createElement('td');
		const tokensButton = document.createElement('button');
		tokensButton.textContent = 'Tokens';
		tokensButton.classList.add('tokens-btn');
		tokensButton.onclick = () => openTokenModal(subscription['topic_filter']);
		actionsCell.appendChild(tokensButton);

		const unsubscribeButton = document.createElement('button');
		unsubscribeButton.textContent = 'Unsubscribe';
		unsubscribeButton.classList.add('unsubscribe-btn');
		unsubscribeButton.onclick = () =>
			unsubscribe(subscription['topic_filter'], subscription['hooks']);
		actionsCell.appendChild(unsubscribeButton);
		row.appendChild(actionsCell);

		subscriptionContainer.appendChild(row);
	});
}

function platform_icon(hook, iconCell) {
	if (hook.hook.platform.toLowerCase() === 'google') {
		const googleIcon = document.createElement('img');
		googleIcon.src = '/static/icons/google-icon.png'; // Path to your Google icon
		googleIcon.alt = 'Google';
		googleIcon.classList.add('icon'); // Add a class for styling
		iconCell.appendChild(googleIcon);
	} else if (hook.hook.platform.toLowerCase() === 'mattermost') {
		const mattermostIcon = document.createElement('img');
		mattermostIcon.src = '/static/icons/mattermost-icon.png'; // Path to your mattermost icon
		mattermostIcon.alt = 'Mattermost';
		mattermostIcon.classList.add('icon'); // Add a class for styling
		iconCell.appendChild(mattermostIcon);
	} else if (hook.hook.platform.toLowerCase() === 'slack') {
		const slackIcon = document.createElement('img');
		slackIcon.src = '/static/icons/slack-icon.png'; // Path to your mattermost icon
		slackIcon.alt = 'Slack';
		slackIcon.classList.add('icon'); // Add a class for styling
		iconCell.appendChild(slackIcon);
	} else if (hook.hook.platform.toLowerCase() === 'email') {
		const emailIcon = document.createElement('img');
		emailIcon.src = '/static/icons/email-icon.png'; // Path to your mattermost icon
		emailIcon.alt = 'Email';
		emailIcon.classList.add('icon'); // Add a class for styling
		iconCell.appendChild(emailIcon);
	} else {
		iconCell.textContent = 'missing icon';
	}
}

function copyToClipboard(text) {
	navigator.clipboard
		.writeText(text)
		.then(() => {
			alert('Content copied to clipboard!');
		})
		.catch((err) => {
			console.error('Error copying to clipboard:', err);
			alert('Failed to copy content.');
		});
}

async function searchWebhooks() {
	const searchTerm = document
		.getElementById('search-platform')
		.value.trim()
		.toLowerCase();

	try {
		const token = await getToken(); // Token is fetched only once

		const response = await fetch(url + '/api/hooks', {
			method: 'GET',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
		});
		const data = await response.json();
		cachedHooks = data;

		if (['mattermost', 'slack', 'google', 'teams'].includes(searchTerm)) {
			const response = await fetch(url + '/api/hooks/platform/' + searchTerm, {
				method: 'GET',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${token}`,
				},
			});
			const data = await response.json();

			renderWebhooks(data); // Render the filtered data
		} else if (searchTerm.length > 0) {
			const filteredData = data.filter((hook) =>
				hook.organization_id.toLowerCase().includes(searchTerm)
			);
			renderWebhooks(filteredData); // Render the filtered data
		} else if (searchTerm.length == 0) {
			renderWebhooks(data);
		} else {
			renderWebhooks(data); // Render all if search term is empty
		}
	} catch (error) {
		console.error('Error fetching webhooks:', error);
	}
}

async function checkHealthEndpoints() {
	const token = await getToken(); // Token is fetched only once

	await checkMattermostHealth();
	await checkApiHealth();

	async function checkMattermostHealth() {
		const statusIcon = document.getElementById('mattermost-status');
		const statusText = document.getElementById('mattermost-status-text');

		try {
			// No auth — edge may strip Authorization; endpoint is public like /api/health
			const response = await fetch(url + '/api/health/mattermost', {
				method: 'GET',
				headers: {
					'Content-Type': 'application/json',
				},
			});
			console.log(response);
			if (response.status === 200) {
				statusIcon.style.color = 'green';
				statusText.textContent = 'Mattermost';
			} else {
				statusIcon.style.color = 'red';
				statusText.textContent = 'Mattermost';
			}
		} catch (error) {
			statusIcon.style.color = 'red';
			statusText.textContent = 'Mattermost';
		}
	}

	async function checkApiHealth() {
		const statusIcon = document.getElementById('api-status');
		const statusText = document.getElementById('api-status-text');

		try {
			const response = await fetch(url + '/api/health');
			console.log(response);
			if (response.status === 200) {
				// If the response is 200, set green icon and "Healthy"
				statusIcon.style.color = 'green';
				statusText.textContent = 'API';
			} else {
				// If the response is not 200, set red icon and "Unhealthy"
				statusIcon.style.color = 'red';
				statusText.textContent = 'API';
			}
		} catch (error) {
			// If there's an error (e.g., network issue), set red icon and "Unreachable"
			statusIcon.style.color = 'red';
			statusText.textContent = 'API';
		}
	}
}

async function sendTestMessage(hookId) {
    const token = await getToken(); // Token is fetched only once

	try {
		// Send the API request
        const response = await fetch(url + '/api/message/simple', {
			method: 'POST',
			headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
			},
            body: JSON.stringify({ hook: hookId }),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
            alert('Message send failed, check console');
			return;
		}

        alert('Message Sent Successfully!');

	} catch (error) {
		console.error(error);
	}
}

async function sendMessage() {
	const token = await getToken(); // Token is fetched only once

	const topicInput = document.getElementById('topic_filter');
	const messageInput = document.getElementById('message');
	const responseDiv = document.getElementById('response');

	// Retrieve values from input fields
	const topic = topicInput.value.trim();
	const message = messageInput.value.trim();

	// Check if topic and message are valid
	if (!topic || !message) {
		alert('Both topic and message are required!');
		return;
	}

	try {
		// Send the API request
		const response = await fetch(url + '/api/message', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ topic: topic, message: message }),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
			alert('Message send failed, check console');

			topicInput.value = '';
			messageInput.value = '';
			return;
		}

		alert('Message Sent Successfully!');

		// Clear input fields
		topicInput.value = '';
		messageInput.value = '';
	} catch (error) {
		console.error(error);
	}
}

function ensureStringList(input) {
	// If the input is already an array of strings, return it as is
	if (Array.isArray(input)) {
		// Ensure all elements are strings, and return the array
		return input.map((item) => String(item));
	}

	// If the input is a single string, split it by commas and trim each item
	if (typeof input === 'string') {
		return input
			.split(',')
			.map((item) => item.trim())
			.filter((item) => item.length > 0);
	}

	// If the input is neither a string nor an array, return an empty array
	return [];
}

async function subscribe() {
	const token = await getToken(); // Token is fetched only once

	const topicInput = document.getElementById('topicmongo');
	const mongoidInput = document.getElementById('mongoid');

	// Retrieve values from input fields
	const topicFilter = topicInput.value.trim();

	const mongoids = ensureStringList(mongoidInput.value.trim());

	// Check if topic and message are valid
	if (!topicFilter || !mongoids) {
		alert('Both topic and hooks are required!');
		return;
	}

	try {
		// Send the API request
		const response = await fetch(url + '/api/subscribe', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ topicFilter: topicFilter, hooks: mongoids }),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
			alert('Subscribe failed, check console');

			return;
		}

		alert('Subscribe Successfully!');

		// Clear input fields
		topicInput.value = '';
		mongoidInput.value = '';
		await fetchContent();
	} catch (error) {
		console.error(error);
	}
}

async function unsubscribeFromForm() {
	const token = await getToken(); // Token is fetched only once

	const topicInput = document.getElementById('topicmongo');
	const mongoidInput = document.getElementById('mongoid');

	// Retrieve values from input fields
	const topicFilter = topicInput.value.trim();

	const mongoids = ensureStringList(mongoidInput.value.trim());

	// Check if topic and message are valid
	if (!topicFilter || !mongoids) {
		alert('Both topic and hooks are required!');
		return;
	}

	try {
		// Send the API request
		const response = await fetch(url + '/api/unsubscribe', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ topicFilter: topicFilter, hooks: mongoids }),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
			alert('Unsubscribe failed, check console');

			return;
		}

		alert('Successfully Unsubscribed');

		// Clear input fields
		topicInput.value = '';
		mongoidInput.value = '';
		await fetchContent();
	} catch (error) {
		console.error(error);
	}
}

async function unsubscribe(topic, mongoidz) {
	const token = await getToken(); // Token is fetched only once

	const topicFilter = topic.trim();
	const mongoids = ensureStringList(mongoidz);

	// Check if topic and message are valid
	if (!topicFilter || !mongoids) {
		alert('Both topic and hooks are required!');
		return;
	}

	try {
		// Send the API request
		const response = await fetch(url + '/api/unsubscribe', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ topicFilter: topicFilter, hooks: mongoids }),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
			alert('Unsubscribe failed, check console');

			return;
		}

		alert('Successfully Unsubscribed');
		await fetchContent();
	} catch (error) {
		console.error(error);
	}
}

async function createHook() {
	const token = await getToken(); // Token is fetched only once

	const hookOrgIdInput = document.getElementById('organization_id');
	const hookUrlInput = document.getElementById('hook_url');
	const hookPlatformInput = document.getElementById('platform');
	const hookDisplayNameInput = document.getElementById('display_name');

	// Retrieve values from input fields
	const hookOrgId = hookOrgIdInput.value.trim();
	const hookUrl = hookUrlInput.value.trim();
	const hookPlatform = hookPlatformInput.value.trim();
	const hookDisplayName = hookDisplayNameInput.value.trim();

	// Check if topic and message are valid
	if (!hookOrgId || !hookUrl || !hookPlatform || !hookDisplayName) {
		alert('Organisation ID, Hook Url, Platform, and Display Name Required');
		return;
	}

	try {
		// Send the API request
		const response = await fetch(url + '/api/hooks', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({
				hooks: [
					{
						organization_id: hookOrgId,
						hook: {
							url: hookUrl,
							display_name: hookDisplayName,
							platform: hookPlatform,
						},
					},
				],
			}),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
			showErrorPopup(
				'Hook Creation Failed',
				formatApiError(responseData, response.status)
			);
			return;
		}

		alert('Hook Created Successfully!');

		hookOrgIdInput.value = '';
		hookUrlInput.value = '';
		hookPlatformInput.value = '';
		hookDisplayNameInput.value = '';
		await fetchContent();
	} catch (error) {
		console.error(error);
		showErrorPopup(
			'Hook Creation Failed',
			error.message || 'An unexpected network error occurred.'
		);
	}
}

function formatApiError(responseData, status) {
	if (!responseData) {
		return `Request failed with status ${status}.`;
	}
	if (typeof responseData.detail === 'string') {
		return responseData.detail;
	}
	if (Array.isArray(responseData.detail)) {
		return responseData.detail
			.map((item) => {
				if (typeof item === 'string') return item;
				const loc = item.loc ? item.loc.join('.') : '';
				return loc ? `${loc}: ${item.msg}` : item.msg || JSON.stringify(item);
			})
			.join('\n');
	}
	if (responseData.message) {
		return responseData.message;
	}
	return JSON.stringify(responseData, null, 2);
}

function showErrorPopup(title, details) {
	const popup = document.getElementById('error-popup');
	const titleEl = document.getElementById('error-popup-title');
	const detailsEl = document.getElementById('error-popup-details');
	if (!popup || !titleEl || !detailsEl) {
		alert(`${title}\n\n${details}`);
		return;
	}
	titleEl.textContent = title;
	detailsEl.textContent = details;
	popup.classList.add('visible');
}

function hideErrorPopup() {
	const popup = document.getElementById('error-popup');
	if (popup) {
		popup.classList.remove('visible');
	}
}

async function deleteHook(hookId, displayName) {
	const label = displayName || hookId;
	if (!confirm(`Delete hook "${label}"?\n\nThis cannot be undone.`)) {
		return;
	}

	const token = await getToken();

	try {
		const response = await fetch(url + '/api/hooks', {
			method: 'DELETE',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ hooks: [hookId], topicFilter: '*' }),
		});
		const responseData = await response.json();

		if (!response.ok) {
			console.error(responseData);
			showErrorPopup(
				'Hook Deletion Failed',
				formatApiError(responseData, response.status)
			);
			return;
		}

		alert('Hook Deleted Successfully!');
		await fetchContent();
	} catch (error) {
		console.error(error);
		showErrorPopup(
			'Hook Deletion Failed',
			error.message || 'An unexpected network error occurred.'
		);
	}
}

function setupHookIdSearch() {
	const mongoidInput = document.getElementById('mongoid');
	const suggestionsEl = document.getElementById('hook-id-suggestions');
	if (!mongoidInput || !suggestionsEl) {
		return;
	}

	function hideSuggestions() {
		suggestionsEl.innerHTML = '';
		suggestionsEl.classList.remove('visible');
	}

	function getCurrentSearchTerm() {
		const value = mongoidInput.value;
		const parts = value.split(',');
		return parts[parts.length - 1].trim().toLowerCase();
	}

	function replaceCurrentTerm(hookId) {
		const value = mongoidInput.value;
		const lastComma = value.lastIndexOf(',');
		if (lastComma === -1) {
			mongoidInput.value = hookId;
		} else {
			mongoidInput.value = value.substring(0, lastComma + 1) + ' ' + hookId;
		}
		mongoidInput.focus();
		hideSuggestions();
	}

	function showSuggestions() {
		const term = getCurrentSearchTerm();
		if (!term || term.length < 1) {
			hideSuggestions();
			return;
		}

		const matches = cachedHooks.filter((hook) => {
			const name = (hook.hook?.display_name || '').toLowerCase();
			const id = (hook.hook_id || '').toLowerCase();
			return name.includes(term) || id.includes(term);
		}).slice(0, 8);

		if (matches.length === 0) {
			hideSuggestions();
			return;
		}

		suggestionsEl.innerHTML = '';
		matches.forEach((hook) => {
			const item = document.createElement('div');
			item.classList.add('suggestion-item');
			item.textContent = `${hook.hook.display_name} (${hook.hook_id})`;
			item.onmousedown = (e) => {
				e.preventDefault();
				replaceCurrentTerm(hook.hook_id);
			};
			suggestionsEl.appendChild(item);
		});
		suggestionsEl.classList.add('visible');
	}

	mongoidInput.addEventListener('input', showSuggestions);
	mongoidInput.addEventListener('focus', showSuggestions);
	mongoidInput.addEventListener('blur', () => {
		setTimeout(hideSuggestions, 150);
	});
}

checkHealthEndpoints();
setInterval(checkHealthEndpoints, 30000);
// Event Listeners
document.addEventListener('DOMContentLoaded', fetchContent);
document.addEventListener('DOMContentLoaded', () => {
	const sendButton = document.getElementById('sendButton');

	sendButton.addEventListener('click', sendMessage);
});

document.addEventListener('DOMContentLoaded', () => {
	const subscribeButton = document.getElementById('subscribeButton');
	subscribeButton.addEventListener('click', subscribe);
});


document.addEventListener('DOMContentLoaded', () => {
	const unSubscribeButton = document.getElementById('unSubscribeButton');
	unSubscribeButton.addEventListener('click', unsubscribeFromForm);
});

document.addEventListener('DOMContentLoaded', () => {
	const hookCreateButton = document.getElementById('hookCreateButton');
	hookCreateButton.addEventListener('click', createHook);
});

document.addEventListener('DOMContentLoaded', () => {
	setupHookIdSearch();
	const errorPopupClose = document.getElementById('error-popup-close');
	if (errorPopupClose) {
		errorPopupClose.addEventListener('click', hideErrorPopup);
	}
	const errorPopup = document.getElementById('error-popup');
	if (errorPopup) {
		errorPopup.addEventListener('click', (e) => {
			if (e.target === errorPopup) {
				hideErrorPopup();
			}
		});
	}
});

/* ======================= Subscription tokens ======================= */
// Optional per-subscription message tokens. Managed through the same /api proxy
// (Authorization bearer attached below / by the BFF). Plaintext is shown once.

let tokenModalTopic = null;
let tokenExampleLang = 'curl';
// Holds the most recently generated plaintext token so examples are copy-paste
// ready; falls back to a placeholder once the modal is reopened.
let tokenExampleValue = 'YOUR_SUBSCRIPTION_TOKEN';
const TOKEN_PLACEHOLDER = 'YOUR_SUBSCRIPTION_TOKEN';

function openTokenModal(topicFilter) {
	tokenModalTopic = topicFilter;
	tokenExampleValue = TOKEN_PLACEHOLDER;
	const overlay = document.getElementById('token-overlay');
	const topicEl = document.getElementById('token-topic');
	const labelInput = document.getElementById('token-label');
	const newBox = document.getElementById('token-new');
	if (topicEl) topicEl.textContent = topicFilter;
	if (labelInput) labelInput.value = '';
	if (newBox) newBox.style.display = 'none';
	if (overlay) overlay.classList.add('visible');
	renderTokenExample();
	loadSubscriptionTokens();
}

// Derive a concrete, valid example topic from an MQTT-style filter: '+' matches a
// single level, '#' matches the rest. The /api/message topic must not contain + or #.
function exampleTopicFromFilter(filter) {
	if (!filter) return 'your/topic';
	const out = [];
	const parts = filter.split('/');
	for (const part of parts) {
		if (part === '#') {
			out.push('example');
			break;
		}
		out.push(part === '+' ? 'value' : part);
	}
	return out.join('/');
}

function buildTokenExample(lang, endpoint, topic, token) {
	const body = { topic, message: 'Hello from CMM' };
	if (lang === 'python') {
		return [
			'import requests',
			'',
			'resp = requests.post(',
			`    "${endpoint}",`,
			`    headers={"X-Subscription-Token": "${token}"},`,
			`    json=${JSON.stringify(body)},`,
			'    timeout=10,',
			')',
			'print(resp.status_code, resp.json())',
		].join('\n');
	}
	if (lang === 'node') {
		return [
			`const resp = await fetch("${endpoint}", {`,
			'  method: "POST",',
			'  headers: {',
			'    "Content-Type": "application/json",',
			`    "X-Subscription-Token": "${token}",`,
			'  },',
			`  body: JSON.stringify(${JSON.stringify(body)}),`,
			'});',
			'console.log(resp.status, await resp.json());',
		].join('\n');
	}
	// curl (default)
	return [
		`curl -X POST '${endpoint}' \\`,
		`  -H 'Content-Type: application/json' \\`,
		`  -H 'X-Subscription-Token: ${token}' \\`,
		`  -d '${JSON.stringify(body)}'`,
	].join('\n');
}

function renderTokenExample() {
	const codeEl = document.getElementById('token-example-code');
	if (!codeEl) return;
	const endpoint = `${url}/api/message`;
	const topic = exampleTopicFromFilter(tokenModalTopic);
	codeEl.textContent = buildTokenExample(
		tokenExampleLang,
		endpoint,
		topic,
		tokenExampleValue
	);
}

function closeTokenModal() {
	const overlay = document.getElementById('token-overlay');
	if (overlay) overlay.classList.remove('visible');
	tokenModalTopic = null;
}

async function loadSubscriptionTokens() {
	if (!tokenModalTopic) return;
	const token = await getToken();
	const listEl = document.getElementById('token-list');
	if (listEl) listEl.innerHTML = '';

	try {
		const response = await fetch(
			url +
				'/api/subscriptions/tokens?topicFilter=' +
				encodeURIComponent(tokenModalTopic),
			{
				method: 'GET',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bearer ${token}`,
				},
			}
		);
		const data = await response.json();
		if (!response.ok) {
			showErrorPopup(
				'Could not load tokens',
				formatApiError(data, response.status)
			);
			return;
		}
		renderSubscriptionTokens(data);
	} catch (error) {
		console.error(error);
		showErrorPopup(
			'Could not load tokens',
			error.message || 'An unexpected network error occurred.'
		);
	}
}

function renderSubscriptionTokens(tokens) {
	const listEl = document.getElementById('token-list');
	if (!listEl) return;
	listEl.innerHTML = '';

	if (!Array.isArray(tokens) || tokens.length === 0) {
		const row = document.createElement('tr');
		const cell = document.createElement('td');
		cell.colSpan = 5;
		cell.classList.add('token-empty');
		cell.textContent = 'No tokens generated yet.';
		row.appendChild(cell);
		listEl.appendChild(row);
		return;
	}

	tokens.forEach((tok) => {
		const row = document.createElement('tr');

		const labelCell = document.createElement('td');
		labelCell.textContent = tok.label || '(no label)';
		row.appendChild(labelCell);

		const prefixCell = document.createElement('td');
		const prefixCode = document.createElement('code');
		prefixCode.textContent = `${tok.prefix || ''}…`;
		prefixCell.appendChild(prefixCode);
		row.appendChild(prefixCell);

		const createdCell = document.createElement('td');
		createdCell.textContent = tok.created_at
			? new Date(tok.created_at).toLocaleString()
			: '';
		row.appendChild(createdCell);

		const statusCell = document.createElement('td');
		statusCell.textContent = tok.revoked ? 'Revoked' : 'Active';
		statusCell.classList.add(tok.revoked ? 'token-revoked' : 'token-active');
		row.appendChild(statusCell);

		const actionsCell = document.createElement('td');
		if (!tok.revoked) {
			const revokeButton = document.createElement('button');
			revokeButton.textContent = 'Revoke';
			revokeButton.classList.add('token-revoke-btn');
			revokeButton.onclick = () => revokeSubscriptionToken(tok.id, tok.label);
			actionsCell.appendChild(revokeButton);
		}
		row.appendChild(actionsCell);

		listEl.appendChild(row);
	});
}

async function generateSubscriptionToken() {
	if (!tokenModalTopic) return;
	const token = await getToken();
	const labelInput = document.getElementById('token-label');
	const label = labelInput ? labelInput.value.trim() : '';

	try {
		const response = await fetch(url + '/api/subscriptions/tokens', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({
				topicFilter: tokenModalTopic,
				label: label || null,
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			showErrorPopup(
				'Token generation failed',
				formatApiError(data, response.status)
			);
			return;
		}

		const newBox = document.getElementById('token-new');
		const newValue = document.getElementById('token-new-value');
		if (newValue) newValue.textContent = data.token;
		if (newBox) newBox.style.display = 'block';
		if (labelInput) labelInput.value = '';
		// Make the code examples copy-paste ready with the real token.
		tokenExampleValue = data.token;
		renderTokenExample();
		await loadSubscriptionTokens();
	} catch (error) {
		console.error(error);
		showErrorPopup(
			'Token generation failed',
			error.message || 'An unexpected network error occurred.'
		);
	}
}

async function revokeSubscriptionToken(tokenId, label) {
	if (!tokenModalTopic) return;
	const name = label || tokenId;
	if (!confirm(`Revoke token "${name}"?\n\nThis cannot be undone.`)) {
		return;
	}
	const token = await getToken();

	try {
		const response = await fetch(url + '/api/subscriptions/tokens/revoke', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ topicFilter: tokenModalTopic, tokenId }),
		});
		const data = await response.json();
		if (!response.ok) {
			showErrorPopup(
				'Token revocation failed',
				formatApiError(data, response.status)
			);
			return;
		}
		await loadSubscriptionTokens();
	} catch (error) {
		console.error(error);
		showErrorPopup(
			'Token revocation failed',
			error.message || 'An unexpected network error occurred.'
		);
	}
}

function copyNewToken() {
	const newValue = document.getElementById('token-new-value');
	if (!newValue || !newValue.textContent) return;
	const text = newValue.textContent;
	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(text).catch(() => {});
	} else {
		const range = document.createRange();
		range.selectNode(newValue);
		const sel = window.getSelection();
		sel.removeAllRanges();
		sel.addRange(range);
		try {
			document.execCommand('copy');
		} catch (e) {
			/* noop */
		}
		sel.removeAllRanges();
	}
	const copyBtn = document.getElementById('token-copy');
	if (copyBtn) {
		const original = copyBtn.textContent;
		copyBtn.textContent = 'Copied!';
		setTimeout(() => {
			copyBtn.textContent = original;
		}, 1500);
	}
}

document.addEventListener('DOMContentLoaded', () => {
	const tokenClose = document.getElementById('token-close');
	if (tokenClose) tokenClose.addEventListener('click', closeTokenModal);

	const tokenOverlay = document.getElementById('token-overlay');
	if (tokenOverlay) {
		tokenOverlay.addEventListener('click', (e) => {
			if (e.target === tokenOverlay) closeTokenModal();
		});
	}

	const generateBtn = document.getElementById('token-generate');
	if (generateBtn)
		generateBtn.addEventListener('click', generateSubscriptionToken);

	const copyBtn = document.getElementById('token-copy');
	if (copyBtn) copyBtn.addEventListener('click', copyNewToken);

	const langTabs = document.getElementById('token-lang-tabs');
	if (langTabs) {
		langTabs.addEventListener('click', (e) => {
			const btn = e.target.closest('button[data-lang]');
			if (!btn) return;
			tokenExampleLang = btn.getAttribute('data-lang');
			langTabs
				.querySelectorAll('button[data-lang]')
				.forEach((b) => b.classList.toggle('active', b === btn));
			renderTokenExample();
		});
	}

	const exampleCopy = document.getElementById('token-example-copy');
	if (exampleCopy) {
		exampleCopy.addEventListener('click', () => {
			const codeEl = document.getElementById('token-example-code');
			if (!codeEl) return;
			copyTextToClipboard(codeEl.textContent, exampleCopy);
		});
	}
});

// Shared clipboard helper with a temporary "Copied!" affordance.
function copyTextToClipboard(text, buttonEl) {
	if (!text) return;
	if (navigator.clipboard && navigator.clipboard.writeText) {
		navigator.clipboard.writeText(text).catch(() => {});
	} else {
		const ta = document.createElement('textarea');
		ta.value = text;
		document.body.appendChild(ta);
		ta.select();
		try {
			document.execCommand('copy');
		} catch (e) {
			/* noop */
		}
		document.body.removeChild(ta);
	}
	if (buttonEl) {
		const original = buttonEl.textContent;
		buttonEl.textContent = 'Copied!';
		setTimeout(() => {
			buttonEl.textContent = original;
		}, 1500);
	}
}

/* ============================ Setup Wizard ============================ */
// Self-contained guided flow: create a hook -> subscribe it to a topic ->
// send a test message. Reuses getToken(), url, formatApiError() and
// fetchContent() from above; all wizard DOM ids are prefixed wiz_/wizard-.

const wizardState = {
	step: 1,
	// Each entry: { organization_id, url, display_name, platform, id }
	// id is null until the hook has been created in the backend.
	hooks: [],
	topicFilter: '',
	busy: false,
};

function wizardEl(id) {
	return document.getElementById(id);
}

function openWizard() {
	wizardState.step = 1;
	wizardState.hooks = [];
	wizardState.topicFilter = '';
	wizardState.busy = false;

	[
		'wiz_organization_id',
		'wiz_hook_url',
		'wiz_platform',
		'wiz_display_name',
		'wiz_topic_filter',
		'wiz_msg_topic',
		'wiz_msg_body',
	].forEach((id) => {
		const el = wizardEl(id);
		if (el) el.value = '';
	});
	wizardEl('wiz_msg_body').value = 'Test message from the CMM setup wizard.';

	wizardRenderHookList();
	wizardSetStatus('', '');
	wizardGoTo(1);
	wizardEl('wizard-overlay').classList.add('visible');
}

function wizardCreatedHooks() {
	return wizardState.hooks.filter((h) => h.id);
}

function wizardPendingHooks() {
	return wizardState.hooks.filter((h) => !h.id);
}

// Pull whatever is currently typed in the step-1 fields into a hook object,
// or return null if nothing meaningful is entered.
function wizardReadHookFields() {
	const organizationId = wizardEl('wiz_organization_id').value.trim();
	const url = wizardEl('wiz_hook_url').value.trim();
	const platform = wizardEl('wiz_platform').value.trim();
	const displayName = wizardEl('wiz_display_name').value.trim();

	if (!organizationId && !url && !platform && !displayName) {
		return null;
	}
	if (!organizationId || !url || !platform || !displayName) {
		return { incomplete: true };
	}
	return {
		organization_id: organizationId,
		url: url,
		display_name: displayName,
		platform: platform,
		id: null,
	};
}

function wizardClearHookFields() {
	['wiz_organization_id', 'wiz_hook_url', 'wiz_platform', 'wiz_display_name'].forEach(
		(id) => {
			wizardEl(id).value = '';
		}
	);
	wizardEl('wiz_organization_id').focus();
}

function wizardAddHookToList() {
	if (wizardState.busy) return;
	const hook = wizardReadHookFields();
	if (!hook) {
		wizardSetStatus('Fill in the hook fields first.', 'error');
		return;
	}
	if (hook.incomplete) {
		wizardSetStatus(
			'Organization ID, Hook URL, Platform and Display Name are all required.',
			'error'
		);
		return;
	}
	wizardState.hooks.push(hook);
	wizardClearHookFields();
	wizardRenderHookList();
	wizardSetStatus(`"${hook.display_name}" added — add more or continue.`, 'success');
}

function wizardRemoveHook(index) {
	if (wizardState.busy) return;
	const hook = wizardState.hooks[index];
	if (!hook || hook.id) return; // never remove an already-created hook here
	wizardState.hooks.splice(index, 1);
	wizardRenderHookList();
}

function wizardRenderHookList() {
	const list = wizardEl('wiz_hook_list');
	if (!list) return;
	list.innerHTML = '';
	wizardState.hooks.forEach((hook, index) => {
		const li = document.createElement('li');
		if (hook.id) li.classList.add('created');

		const label = document.createElement('span');
		label.innerHTML = `<strong>${hook.display_name}</strong> <span class="wizard-hook-meta">(${hook.platform})</span>`;
		li.appendChild(label);

		if (hook.id) {
			const tag = document.createElement('span');
			tag.className = 'wizard-hook-created-tag';
			tag.textContent = '\u2713 created';
			li.appendChild(tag);
		} else {
			const remove = document.createElement('button');
			remove.type = 'button';
			remove.className = 'wizard-hook-remove';
			remove.textContent = 'Remove';
			remove.onclick = () => wizardRemoveHook(index);
			li.appendChild(remove);
		}
		list.appendChild(li);
	});
}

function closeWizard() {
	wizardEl('wizard-overlay').classList.remove('visible');
}

function wizardSetStatus(message, type) {
	const el = wizardEl('wizard-status');
	if (!el) return;
	el.textContent = message || '';
	el.className = 'wizard-status' + (type ? ' ' + type : '');
}

function wizardSetBusy(busy) {
	wizardState.busy = busy;
	const nextBtn = wizardEl('wizard-next');
	const backBtn = wizardEl('wizard-back');
	if (nextBtn) nextBtn.disabled = busy;
	if (backBtn) backBtn.disabled = busy;
}

function wizardGoTo(step) {
	wizardState.step = step;

	document.querySelectorAll('.wizard-pane').forEach((pane) => {
		pane.hidden = Number(pane.dataset.pane) !== step;
	});

	document.querySelectorAll('#wizard-steps li').forEach((li) => {
		const s = Number(li.dataset.step);
		li.classList.remove('active', 'done');
		if (step >= 4 || s < step) {
			li.classList.add('done');
		} else if (s === step) {
			li.classList.add('active');
		}
	});

	const backBtn = wizardEl('wizard-back');
	const nextBtn = wizardEl('wizard-next');
	backBtn.hidden = step === 1 || step === 4;
	const labels = {
		1: 'Create hooks & continue',
		2: 'Subscribe & continue',
		3: 'Send test message',
		4: 'Finish',
	};
	nextBtn.textContent = labels[step];

	if (step === 2) {
		const created = wizardCreatedHooks();
		const label = wizardEl('wiz_created_hook_label');
		if (label) {
			label.textContent =
				created.length === 1
					? `hook "${created[0].display_name}"`
					: `${created.length} hooks`;
		}
	}

	if (step !== 4) {
		wizardSetStatus('', '');
	}
}

async function wizardNext() {
	if (wizardState.busy) return;
	const step = wizardState.step;
	if (step === 1) return wizardCreateHooks();
	if (step === 2) return wizardSubscribe();
	if (step === 3) return wizardSendTest();
	if (step === 4) {
		closeWizard();
		await fetchContent();
	}
}

function wizardBack() {
	if (wizardState.busy) return;
	if (wizardState.step > 1 && wizardState.step < 4) {
		wizardGoTo(wizardState.step - 1);
	}
}

async function wizardCreateHooks() {
	// Fold any values still typed in the fields into the list, so a single-hook
	// user doesn't have to click "Add" then "Continue".
	const typed = wizardReadHookFields();
	if (typed && typed.incomplete) {
		wizardSetStatus(
			'Finish the current hook fields (or clear them) before continuing.',
			'error'
		);
		return;
	}
	if (typed) {
		wizardState.hooks.push(typed);
		wizardClearHookFields();
		wizardRenderHookList();
	}

	const pending = wizardPendingHooks();
	// Nothing new to create — just move on if some hooks already exist.
	if (pending.length === 0) {
		if (wizardCreatedHooks().length > 0) {
			wizardGoTo(2);
		} else {
			wizardSetStatus('Add at least one hook.', 'error');
		}
		return;
	}

	wizardSetBusy(true);
	wizardSetStatus(
		`Creating ${pending.length} hook${pending.length > 1 ? 's' : ''}…`,
		'busy'
	);
	try {
		const token = await getToken();
		const response = await fetch(url + '/api/hooks', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({
				hooks: pending.map((h) => ({
					organization_id: h.organization_id,
					hook: {
						url: h.url,
						display_name: h.display_name,
						platform: h.platform,
					},
				})),
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			wizardSetStatus(formatApiError(data, response.status), 'error');
			return;
		}
		const insertedIds = data.inserted_ids || [];
		if (insertedIds.length !== pending.length) {
			wizardSetStatus(
				`Expected ${pending.length} new hook id(s) but got ${insertedIds.length}.`,
				'error'
			);
			return;
		}
		// inserted_ids come back in the same order as the hooks we sent.
		pending.forEach((h, i) => {
			h.id = String(insertedIds[i]);
		});
		wizardRenderHookList();
		await fetchContent();
		wizardGoTo(2);
	} catch (error) {
		console.error(error);
		wizardSetStatus(error.message || 'Network error while creating hooks.', 'error');
	} finally {
		wizardSetBusy(false);
	}
}

async function wizardSubscribe() {
	const topicFilter = wizardEl('wiz_topic_filter').value.trim();
	if (!topicFilter) {
		wizardSetStatus('A topic filter is required.', 'error');
		return;
	}

	wizardSetBusy(true);
	wizardSetStatus('Subscribing…', 'busy');
	try {
		const token = await getToken();
		const response = await fetch(url + '/api/subscribe', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({
				topicFilter: topicFilter,
				hooks: wizardCreatedHooks().map((h) => h.id),
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			wizardSetStatus(formatApiError(data, response.status), 'error');
			return;
		}
		wizardState.topicFilter = topicFilter;
		// Prefill a concrete test topic by dropping trailing +/# wildcard segments.
		const suggested = topicFilter.replace(/\/?[#+](?:\/[#+])*$/, '');
		wizardEl('wiz_msg_topic').value = suggested || topicFilter;
		await fetchContent();
		wizardGoTo(3);
	} catch (error) {
		console.error(error);
		wizardSetStatus(error.message || 'Network error while subscribing.', 'error');
	} finally {
		wizardSetBusy(false);
	}
}

async function wizardSendTest() {
	const topic = wizardEl('wiz_msg_topic').value.trim();
	const message = wizardEl('wiz_msg_body').value.trim();
	if (!topic || !message) {
		wizardSetStatus('Both topic and message are required.', 'error');
		return;
	}
	if (/[#+]/.test(topic)) {
		wizardSetStatus('Topic must be concrete — remove any + or # wildcards.', 'error');
		return;
	}

	wizardSetBusy(true);
	wizardSetStatus('Sending test message…', 'busy');
	try {
		const token = await getToken();
		const response = await fetch(url + '/api/message', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${token}`,
			},
			body: JSON.stringify({ topic: topic, message: message }),
		});
		const data = await response.json();
		if (!response.ok) {
			wizardSetStatus(formatApiError(data, response.status), 'error');
			return;
		}
		wizardEl('wiz_summary').textContent = wizardBuildSummary(topic, data);
		wizardGoTo(4);
		wizardSetStatus('Message sent successfully.', 'success');
	} catch (error) {
		console.error(error);
		wizardSetStatus(error.message || 'Network error while sending message.', 'error');
	} finally {
		wizardSetBusy(false);
	}
}

function wizardBuildSummary(topic, messageResponse) {
	const created = wizardCreatedHooks();
	const myIds = new Set(created.map((h) => h.id));
	// The endpoint routes the topic to every matching subscription's hooks; scope
	// the report to just the hooks this wizard created so the count isn't skewed
	// by other subscriptions that happen to match the same topic.
	const results = Array.isArray(messageResponse && messageResponse.results)
		? messageResponse.results
		: [];
	const mine = results.filter((r) => myIds.has(String(r.hook_id)));

	const lines = [
		`Topic filter: ${wizardState.topicFilter}`,
		`Test topic:   ${topic}`,
		'',
		`Your hooks (${created.length}):`,
	];
	created.forEach((h) => {
		const r = mine.find((x) => String(x.hook_id) === h.id);
		let status;
		if (!r) {
			status = 'not routed — test topic did not match the filter';
		} else if (r.delivered) {
			status = 'delivered';
		} else if (r.status_code) {
			status = `failed (HTTP ${r.status_code})`;
		} else if (r.error) {
			status = `failed (${r.error})`;
		} else {
			status = 'failed';
		}
		lines.push(`  • ${h.display_name} (${h.platform}) — ${status}`);
	});

	const deliveredMine = mine.filter((r) => r.delivered).length;
	lines.push('');
	lines.push(`Delivered to your hooks: ${deliveredMine}/${created.length}`);
	return lines.join('\n');
}

document.addEventListener('DOMContentLoaded', () => {
	const launch = document.getElementById('wizardLaunchButton');
	if (launch) launch.addEventListener('click', openWizard);

	const close = document.getElementById('wizard-close');
	if (close) close.addEventListener('click', closeWizard);

	const next = document.getElementById('wizard-next');
	if (next) next.addEventListener('click', wizardNext);

	const back = document.getElementById('wizard-back');
	if (back) back.addEventListener('click', wizardBack);

	const addHook = document.getElementById('wiz_add_hook');
	if (addHook) addHook.addEventListener('click', wizardAddHookToList);

	const overlay = document.getElementById('wizard-overlay');
	if (overlay) {
		overlay.addEventListener('click', (e) => {
			if (e.target === overlay) closeWizard();
		});
	}
});
