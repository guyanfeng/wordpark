let momentsPromise;

function loadMoments() {
  momentsPromise ??= import("/assets/moments/moments.js");
  return momentsPromise;
}

window.__wordparkMountMoment = (element) => {
  if (!(element instanceof Element) || !element.hasAttribute("data-moment")) {
    return;
  }
  void loadMoments()
    .then(({ mount }) => mount(element))
    .catch(() => {
      element.setAttribute("data-moment-failed", "true");
    });
};

window.__wordparkUnmountMoments = (root) => {
  void loadMoments().then(({ unmountAll }) => {
    if (root instanceof Element || root instanceof Document) {
      unmountAll(root);
    }
  });
};

void loadMoments().then(() => {
  window.dispatchEvent(new Event("wordpark:moments-ready"));
});
