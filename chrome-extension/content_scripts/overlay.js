/**
 * Warning Overlay
 * =================
 * Injected overlay UI that appears when sensitive data is detected.
 * Shows risk level and detected items.
 * Send is blocked — user dismisses the popup to go back and edit.
 */

const FirewallOverlay = (() => {
  let overlayElement = null;
  let currentCallback = null;
  let _visible = false;

  const RISK_COLORS = {
    HIGH: { bg: '#FEE2E2', border: '#EF4444', badge: '#DC2626', text: '#991B1B' },
    MEDIUM: { bg: '#FEF3C7', border: '#F59E0B', badge: '#D97706', text: '#92400E' },
    LOW: { bg: '#D1FAE5', border: '#10B981', badge: '#059669', text: '#065F46' },
  };

  const RISK_ICONS = {
    HIGH: '🛑',
    MEDIUM: '⚠️',
    LOW: 'ℹ️',
  };

  function show(scanResult, onDismiss) {
    hide();

    _visible = true;
    currentCallback = onDismiss;
    const colors = RISK_COLORS[scanResult.risk_level] || RISK_COLORS.MEDIUM;
    const icon = RISK_ICONS[scanResult.risk_level] || '⚠️';

    overlayElement = document.createElement('div');
    overlayElement.id = 'firewall-overlay';
    overlayElement.className = 'firewall-overlay';

    // Build findings HTML
    let findingsHtml = '';
    const findings = scanResult.findings || [];
    const displayFindings = findings.filter(f => f.type !== 'keyword').slice(0, 8);

    if (displayFindings.length > 0) {
      findingsHtml = `
        <div class="firewall-findings">
          <div class="firewall-findings-title">Detected Items:</div>
          <ul class="firewall-findings-list">
            ${displayFindings.map(f => `
              <li class="firewall-finding-item">
                <span class="firewall-finding-type">${f.label || f.type}</span>
                <span class="firewall-finding-value">${f.masked_value || (typeof MaskingUtil !== 'undefined' ? MaskingUtil.mask(f.type, f.value) : '***')}</span>
              </li>
            `).join('')}
          </ul>
        </div>
      `;
    }

    overlayElement.innerHTML = `
      <div class="firewall-overlay-backdrop"></div>
      <div class="firewall-overlay-card" style="border-color: ${colors.border}">
        <div class="firewall-overlay-header" style="background: ${colors.bg}">
          <div class="firewall-overlay-icon">${icon}</div>
          <div class="firewall-overlay-title">
            <h3>Sensitive Data Detected</h3>
            <div class="firewall-overlay-subtitle">
              AI Personal Data Firewall — Send Blocked
            </div>
          </div>
          <div class="firewall-overlay-close" id="firewall-close-btn">&times;</div>
        </div>

        <div class="firewall-overlay-body">
          <div class="firewall-risk-info">
            <div class="firewall-risk-badge" style="background: ${colors.badge}">
              ${scanResult.risk_level}
            </div>
            <div class="firewall-risk-score">
              Risk Score: <strong>${scanResult.risk_score}/100</strong>
            </div>
            <div class="firewall-risk-findings">
              ${scanResult.total_findings} finding(s) detected
            </div>
          </div>

          ${findingsHtml}

          <div class="firewall-recommendation" style="color: ${colors.text}">
            ⛔ Message blocked — please remove sensitive data before sending.
          </div>
        </div>

        <div class="firewall-overlay-actions">
          <div class="firewall-btn firewall-btn-proceed" id="firewall-proceed-btn">
            🚨 Send anyway
          </div>
          <div class="firewall-btn firewall-btn-block" id="firewall-dismiss-btn">
            ✅ Got it, I'll edit my message
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(overlayElement);

    // Animate in
    requestAnimationFrame(() => {
      overlayElement.classList.add('firewall-overlay-visible');
    });

    // ESC key to dismiss
    document.addEventListener('keydown', handleEsc);
  }

  // Global click handler — registered on document capture phase
  // This runs before any other capture listeners because we register it here
  function setupGlobalClickHandler() {
    document.addEventListener('click', (e) => {
      if (!_visible || !overlayElement) return;

      // Check if click is inside the overlay
      const overlay = document.getElementById('firewall-overlay');
      if (!overlay) return;

      // Check if clicked on close button
      const closeBtn = document.getElementById('firewall-close-btn');
      const dismissBtn = document.getElementById('firewall-dismiss-btn');
      const proceedBtn = document.getElementById('firewall-proceed-btn');
      const backdrop = overlay.querySelector('.firewall-overlay-backdrop');

      if (closeBtn && (e.target === closeBtn || closeBtn.contains(e.target))) {
        e.stopImmediatePropagation();
        e.preventDefault();
        dismiss();
        return;
      }

      if (dismissBtn && (e.target === dismissBtn || dismissBtn.contains(e.target))) {
        e.stopImmediatePropagation();
        e.preventDefault();
        dismiss();
        return;
      }

      if (proceedBtn && (e.target === proceedBtn || proceedBtn.contains(e.target))) {
        e.stopImmediatePropagation();
        e.preventDefault();
        proceed();
        return;
      }

      if (backdrop && (e.target === backdrop)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        dismiss();
        return;
      }

      // If clicking anywhere else inside overlay, just stop propagation
      if (overlay.contains(e.target)) {
        e.stopImmediatePropagation();
      }
    }, true); // CAPTURE PHASE — fires before everything else

    // Same for mousedown
    document.addEventListener('mousedown', (e) => {
      if (!_visible || !overlayElement) return;
      const overlay = document.getElementById('firewall-overlay');
      if (overlay && overlay.contains(e.target)) {
        e.stopImmediatePropagation();
      }
    }, true);
  }

  // Set up the global handler immediately
  setupGlobalClickHandler();

  function handleEsc(e) {
    if (e.key === 'Escape' && _visible) {
      dismiss();
    }
  }

  function dismiss() {
    _visible = false;
    document.removeEventListener('keydown', handleEsc);
    const cb = currentCallback;
    currentCallback = null;

    // Remove immediately
    if (overlayElement && overlayElement.parentNode) {
      overlayElement.parentNode.removeChild(overlayElement);
    }
    overlayElement = null;

    if (cb) {
      cb('block');
    }
  }

  function proceed() {
    _visible = false;
    document.removeEventListener('keydown', handleEsc);
    const cb = currentCallback;
    currentCallback = null;

    if (overlayElement && overlayElement.parentNode) {
      overlayElement.parentNode.removeChild(overlayElement);
    }
    overlayElement = null;

    if (cb) {
      cb('proceed');
    }
  }

  function hide() {
    dismiss();
  }

  function isVisible() {
    return _visible;
  }

  return { show, hide, isVisible };
})();

if (typeof window !== 'undefined') {
  window.FirewallOverlay = FirewallOverlay;
}
