import { define, html } from '../lib/component.js';
import { agentName } from '../lib/format.js';
import { icon } from './icon.js';

export const agentBadge = define('b-agent-badge', ({ agent = 'claude' }) => html`<span class="agent">${icon({ icon: 'terminal', size: 'sm' })}${agentName(agent)}</span>`);
