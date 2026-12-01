// サービスワーカー：ツールバーのアイコンでサイドパネルを開く／右クリックメニュー

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.create({
    id: "summarize-page",
    title: "この記事を要約",
    contexts: ["page"],
  });
  chrome.contextMenus.create({
    id: "summarize-selection",
    title: "選択した文章を要約",
    contexts: ["selection"],
  });
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id || tab.windowId === undefined) return;
  // ユーザー操作の直後にだけ open() できるので、先に開いてから依頼を渡す
  await chrome.sidePanel.open({ windowId: tab.windowId });
  await chrome.storage.session.set({
    pendingRequest: {
      tabId: tab.id,
      selection: info.menuItemId === "summarize-selection" ? info.selectionText ?? "" : "",
      at: Date.now(),
    },
  });
});
