// Clicking the extension icon opens the side panel
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Track whether the side panel is currently open
let panelOpen = false;

chrome.runtime.onMessage.addListener((message, sender) => {
  // Toggle side panel from content script (settings gear icon)
  if (message.action === 'openSidePanel' && sender.tab) {
    const tabId = sender.tab.id;
    if (panelOpen) {
      chrome.sidePanel.close({ tabId }).catch(() => {});
    } else {
      chrome.sidePanel.open({ tabId });
    }
  }

  // Side panel lifecycle notifications
  if (message.action === 'sidePanelOpened') {
    panelOpen = true;
  }
  if (message.action === 'sidePanelClosed') {
    panelOpen = false;
  }
});
