// The service worker has no DOM, so downloaded pages are parsed here. DOMParser runs no scripts and
// loads no pictures.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target !== 'offscreen' || sender.id !== chrome.runtime.id || sender.tab) return;
  const doc = new DOMParser().parseFromString(message.html, 'text/html');
  try {
    sendResponse(DealWatchExtract.extract(doc, message.options));
  } catch (error) {
    console.error(error);
    sendResponse(null);
  }
});
