const DEFAULT_PAGE_WIDTH = 1600;
const DEFAULT_PAGE_HEIGHT = 900;
const DEFAULT_MARKER_SIZE = 64;
const STORAGE_VERSION = 1;

const state = {
  icons: [],
  pages: [],
  currentPageId: null,
  selectedItemId: null,
  activeTool: "select",
  activeIconId: null,
  zoom: 1,
  drag: null,
  savedSnapshot: null,
};

const elements = {
  addPageBtn: document.getElementById("addPageBtn"),
  duplicatePageBtn: document.getElementById("duplicatePageBtn"),
  deletePageBtn: document.getElementById("deletePageBtn"),
  deleteSelectedBtn: document.getElementById("deleteSelectedBtn"),
  importBackgroundBtn: document.getElementById("importBackgroundBtn"),
  importIconsBtnTop: document.getElementById("importIconsBtnTop"),
  importIconsBtnSide: document.getElementById("importIconsBtnSide"),
  backgroundInput: document.getElementById("backgroundInput"),
  iconInput: document.getElementById("iconInput"),
  boardSvg: document.getElementById("boardSvg"),
  pageList: document.getElementById("pageList"),
  iconLibrary: document.getElementById("iconLibrary"),
  inspector: document.getElementById("inspector"),
  toolButtons: Array.from(document.querySelectorAll(".tool-button")),
  zoomLabel: document.getElementById("zoomLabel"),
  zoomInBtn: document.getElementById("zoomInBtn"),
  zoomOutBtn: document.getElementById("zoomOutBtn"),
  fitViewBtn: document.getElementById("fitViewBtn"),
  exportBtn: document.getElementById("exportBtn"),
  stageViewport: document.getElementById("stageViewport"),
  statusText: document.getElementById("statusText"),
};

initialize();

function initialize() {
  const restored = restoreProject();
  if (!restored) {
    const initialPage = createBlankPage("页面 1");
    state.pages = [initialPage];
    state.currentPageId = initialPage.id;
    fitToViewport();
  }

  bindUiEvents();
  render();
}

function bindUiEvents() {
  elements.addPageBtn.addEventListener("click", () => {
    const page = createBlankPage(`页面 ${state.pages.length + 1}`);
    state.pages.push(page);
    state.currentPageId = page.id;
    state.selectedItemId = null;
    setTool("select");
    fitToViewport();
    commit("已新建页面");
  });

  elements.duplicatePageBtn.addEventListener("click", () => {
    const currentPage = getCurrentPage();
    if (!currentPage) {
      return;
    }
    const clone = structuredClone(currentPage);
    clone.id = uid("page");
    clone.name = `${currentPage.name} 副本`;
    clone.items = clone.items.map((item) => ({ ...item, id: uid(item.type) }));
    state.pages.push(clone);
    state.currentPageId = clone.id;
    state.selectedItemId = null;
    setTool("select");
    fitToViewport();
    commit("已复制当前页面");
  });

  elements.deletePageBtn.addEventListener("click", () => {
    if (state.pages.length <= 1) {
      window.alert("至少保留一个页面。");
      return;
    }
    const currentPage = getCurrentPage();
    if (!currentPage) {
      return;
    }
    const confirmed = window.confirm(`确定删除“${currentPage.name}”吗？`);
    if (!confirmed) {
      return;
    }
    const currentIndex = state.pages.findIndex((page) => page.id === currentPage.id);
    state.pages.splice(currentIndex, 1);
    const fallback = state.pages[Math.max(0, currentIndex - 1)];
    state.currentPageId = fallback.id;
    state.selectedItemId = null;
    commit("已删除当前页面");
  });

  elements.deleteSelectedBtn.addEventListener("click", deleteSelectedItem);

  elements.importBackgroundBtn.addEventListener("click", () => {
    elements.backgroundInput.click();
  });

  elements.importIconsBtnTop.addEventListener("click", () => {
    elements.iconInput.click();
  });

  elements.importIconsBtnSide.addEventListener("click", () => {
    elements.iconInput.click();
  });

  elements.backgroundInput.addEventListener("change", async (event) => {
    const [file] = event.target.files || [];
    if (!file) {
      return;
    }
    await importBackground(file);
    event.target.value = "";
  });

  elements.iconInput.addEventListener("change", async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) {
      return;
    }
    await importIcons(files);
    event.target.value = "";
  });

  elements.toolButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const tool = button.dataset.tool || "select";
      setTool(tool);
      renderToolbar();
      renderStatus();
    });
  });

  elements.zoomInBtn.addEventListener("click", () => {
    setZoom(state.zoom * 1.1);
  });

  elements.zoomOutBtn.addEventListener("click", () => {
    setZoom(state.zoom / 1.1);
  });

  elements.fitViewBtn.addEventListener("click", () => {
    fitToViewport();
    render();
  });

  elements.exportBtn.addEventListener("click", async () => {
    try {
      await exportCurrentPage();
      setStatus("已导出当前页面为 PNG");
    } catch (error) {
      console.error(error);
      window.alert("导出失败，请稍后重试。");
    }
  });

  elements.pageList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-page-id]");
    if (!button) {
      return;
    }
    const pageId = button.dataset.pageId;
    if (!pageId) {
      return;
    }
    state.currentPageId = pageId;
    state.selectedItemId = null;
    state.drag = null;
    fitToViewport();
    render();
  });

  elements.iconLibrary.addEventListener("click", (event) => {
    const renameButton = event.target.closest("[data-icon-rename]");
    if (renameButton) {
      const icon = state.icons.find((entry) => entry.id === renameButton.dataset.iconRename);
      if (!icon) {
        return;
      }
      const nextName = window.prompt("输入图标名称：", icon.name);
      if (!nextName) {
        return;
      }
      icon.name = nextName.trim() || icon.name;
      commit("已更新图标名称");
      return;
    }

    const button = event.target.closest("[data-icon-id]");
    if (!button) {
      return;
    }
    const iconId = button.dataset.iconId;
    if (!iconId) {
      return;
    }
    state.activeIconId = iconId;
    setTool("marker");
    render();
  });

  elements.inspector.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    if (target.hasAttribute("data-page-field")) {
      updatePageField(target, { live: true });
      return;
    }
    if (target.hasAttribute("data-item-field")) {
      updateSelectedItemField(target, { live: true });
    }
  });

  elements.inspector.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    if (target.hasAttribute("data-page-field")) {
      updatePageField(target, { live: false });
      return;
    }
    if (target.hasAttribute("data-item-field")) {
      updateSelectedItemField(target, { live: false });
    }
  });

  elements.boardSvg.addEventListener("pointerdown", handlePointerDown);
  elements.boardSvg.addEventListener("dblclick", handleDoubleClick);
  window.addEventListener("pointermove", handlePointerMove);
  window.addEventListener("pointerup", handlePointerUp);
  window.addEventListener("pointercancel", cancelDrag);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("resize", () => {
    if (state.zoom <= 0.11) {
      fitToViewport();
      render();
    }
  });
}

function createBlankPage(name) {
  return {
    id: uid("page"),
    name,
    width: DEFAULT_PAGE_WIDTH,
    height: DEFAULT_PAGE_HEIGHT,
    background: null,
    items: [],
  };
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function getCurrentPage() {
  return state.pages.find((page) => page.id === state.currentPageId) || null;
}

function getSelectedItem() {
  const page = getCurrentPage();
  if (!page) {
    return null;
  }
  return page.items.find((item) => item.id === state.selectedItemId) || null;
}

function getIcon(iconId) {
  return state.icons.find((entry) => entry.id === iconId) || null;
}

function setTool(tool) {
  state.activeTool = tool;
}

function setZoom(nextZoom) {
  state.zoom = clamp(nextZoom, 0.1, 3);
  renderZoom();
  renderStage();
}

function fitToViewport() {
  const page = getCurrentPage();
  if (!page) {
    return;
  }
  const viewportWidth = Math.max(elements.stageViewport.clientWidth - 80, 240);
  const viewportHeight = Math.max(elements.stageViewport.clientHeight - 80, 240);
  const horizontalZoom = viewportWidth / page.width;
  const verticalZoom = viewportHeight / page.height;
  state.zoom = clamp(Math.min(horizontalZoom, verticalZoom, 1), 0.1, 1);
}

async function importBackground(file) {
  const dataUrl = await readFileAsDataUrl(file);
  const size = await getImageSize(dataUrl);
  const page = getCurrentPage();
  if (!page) {
    return;
  }
  page.background = {
    name: file.name,
    dataUrl,
  };
  page.width = size.width;
  page.height = size.height;
  page.items = page.items.map((item) => clampItemToPage(item, page));
  fitToViewport();
  commit(`已导入地图：${file.name}`);
}

async function importIcons(files) {
  const imported = [];
  for (const file of files) {
    const dataUrl = await readFileAsDataUrl(file);
    const size = await getImageSize(dataUrl);
    imported.push({
      id: uid("icon"),
      name: stripExtension(file.name),
      dataUrl,
      width: size.width,
      height: size.height,
      sourceName: file.name,
    });
  }

  state.icons.unshift(...imported);
  if (!state.activeIconId && imported[0]) {
    state.activeIconId = imported[0].id;
  }
  commit(`已导入 ${imported.length} 个图标`);
}

function stripExtension(fileName) {
  return fileName.replace(/\.[^./\\]+$/, "");
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function getImageSize(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.width, height: image.height });
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function handlePointerDown(event) {
  const page = getCurrentPage();
  if (!page) {
    return;
  }
  const point = svgPointFromEvent(event, page);
  if (!point) {
    return;
  }
  event.preventDefault();

  const handle = event.target.closest("[data-handle]");
  const itemElement = event.target.closest("[data-item-id]");

  if (handle && itemElement) {
    const item = page.items.find((entry) => entry.id === itemElement.dataset.itemId);
    if (!item || item.type !== "arrow") {
      return;
    }
    state.selectedItemId = item.id;
    state.drag = {
      mode: "arrow-handle",
      itemId: item.id,
      handle: handle.dataset.handle,
    };
    render();
    return;
  }

  if (itemElement) {
    const item = page.items.find((entry) => entry.id === itemElement.dataset.itemId);
    if (!item) {
      return;
    }
    state.selectedItemId = item.id;
    const dragState = buildDragState(item, point);
    if (dragState) {
      state.drag = dragState;
    }
    render();
    return;
  }

  if (state.activeTool === "marker") {
    const icon = getIcon(state.activeIconId);
    if (!icon) {
      window.alert("请先导入并选择一个图标。");
      return;
    }
    const marker = createMarkerFromIcon(icon, point, page);
    page.items.push(marker);
    state.selectedItemId = marker.id;
    state.drag = {
      mode: "move-marker",
      itemId: marker.id,
      offsetX: 0,
      offsetY: 0,
    };
    commit("已放置图标", false);
    return;
  }

  if (state.activeTool === "text") {
    const textItem = createTextItem(point);
    page.items.push(textItem);
    state.selectedItemId = textItem.id;
    commit("已添加文字", false);
    return;
  }

  if (state.activeTool === "arrow") {
    const arrow = createArrowItem(point);
    page.items.push(arrow);
    state.selectedItemId = arrow.id;
    state.drag = {
      mode: "create-arrow",
      itemId: arrow.id,
    };
    commit("已开始绘制箭头", false);
    return;
  }

  state.selectedItemId = null;
  render();
}

function handleDoubleClick(event) {
  const page = getCurrentPage();
  if (!page) {
    return;
  }
  if (!(event.target instanceof Element)) {
    return;
  }

  const itemElement = event.target.closest("[data-item-id]");
  if (!itemElement) {
    return;
  }
  const item = page.items.find((entry) => entry.id === itemElement.dataset.itemId);
  if (!item) {
    return;
  }

  if (item.type === "text") {
    const nextText = window.prompt("编辑文字内容：", item.text);
    if (nextText === null) {
      return;
    }
    item.text = nextText;
    commit("已更新文字内容");
    return;
  }

  if (item.type === "marker") {
    const nextLabel = window.prompt("编辑图标名称：", item.label || "");
    if (nextLabel === null) {
      return;
    }
    item.label = nextLabel;
    commit("已更新图标名称");
  }
}

function buildDragState(item, point) {
  if (item.type === "marker") {
    return {
      mode: "move-marker",
      itemId: item.id,
      offsetX: point.x - item.x,
      offsetY: point.y - item.y,
    };
  }
  if (item.type === "text") {
    return {
      mode: "move-text",
      itemId: item.id,
      offsetX: point.x - item.x,
      offsetY: point.y - item.y,
    };
  }
  if (item.type === "arrow") {
    return {
      mode: "move-arrow",
      itemId: item.id,
      originX: point.x,
      originY: point.y,
      startX1: item.x1,
      startY1: item.y1,
      startX2: item.x2,
      startY2: item.y2,
    };
  }
  return null;
}

function handlePointerMove(event) {
  if (!state.drag) {
    return;
  }
  const page = getCurrentPage();
  if (!page) {
    return;
  }
  const item = page.items.find((entry) => entry.id === state.drag.itemId);
  if (!item) {
    return;
  }
  const point = svgPointFromEvent(event, page);
  if (!point) {
    return;
  }

  switch (state.drag.mode) {
    case "move-marker":
      if (item.type !== "marker") {
        break;
      }
      item.x = clamp(point.x - state.drag.offsetX, 0, page.width);
      item.y = clamp(point.y - state.drag.offsetY, 0, page.height);
      break;
    case "move-text":
      if (item.type !== "text") {
        break;
      }
      item.x = clamp(point.x - state.drag.offsetX, 0, page.width);
      item.y = clamp(point.y - state.drag.offsetY, 0, page.height);
      break;
    case "move-arrow":
      if (item.type !== "arrow") {
        break;
      }
      const deltaX = point.x - state.drag.originX;
      const deltaY = point.y - state.drag.originY;
      item.x1 = clamp(state.drag.startX1 + deltaX, 0, page.width);
      item.y1 = clamp(state.drag.startY1 + deltaY, 0, page.height);
      item.x2 = clamp(state.drag.startX2 + deltaX, 0, page.width);
      item.y2 = clamp(state.drag.startY2 + deltaY, 0, page.height);
      break;
    case "arrow-handle":
      if (item.type !== "arrow") {
        break;
      }
      if (state.drag.handle === "start") {
        item.x1 = clamp(point.x, 0, page.width);
        item.y1 = clamp(point.y, 0, page.height);
      } else {
        item.x2 = clamp(point.x, 0, page.width);
        item.y2 = clamp(point.y, 0, page.height);
      }
      break;
    case "create-arrow":
      if (item.type !== "arrow") {
        break;
      }
      item.x2 = clamp(point.x, 0, page.width);
      item.y2 = clamp(point.y, 0, page.height);
      break;
    default:
      break;
  }

  renderStage();
  renderInspector();
}

function handlePointerUp() {
  if (!state.drag) {
    return;
  }
  const dragMode = state.drag.mode;
  state.drag = null;

  if (dragMode === "create-arrow") {
    const item = getSelectedItem();
    if (item && item.type === "arrow" && arrowLength(item) < 8) {
      item.x2 = clamp(item.x1 + 120, 0, getCurrentPage().width);
      item.y2 = clamp(item.y1 + 40, 0, getCurrentPage().height);
    }
  }

  persistProject();
  render();
}

function cancelDrag() {
  if (!state.drag) {
    return;
  }
  state.drag = null;
  render();
}

function handleKeyDown(event) {
  if (event.key === "Delete" || event.key === "Backspace") {
    const activeTag = document.activeElement?.tagName || "";
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") {
      return;
    }
    deleteSelectedItem();
  }

  if (event.key === "Escape") {
    setTool("select");
    render();
  }
}

function deleteSelectedItem() {
  const page = getCurrentPage();
  if (!page || !state.selectedItemId) {
    return;
  }
  const index = page.items.findIndex((item) => item.id === state.selectedItemId);
  if (index === -1) {
    return;
  }
  page.items.splice(index, 1);
  state.selectedItemId = null;
  commit("已删除选中元素");
}

function createMarkerFromIcon(icon, point, page) {
  const aspectRatio = icon.width / icon.height || 1;
  let width = DEFAULT_MARKER_SIZE;
  let height = DEFAULT_MARKER_SIZE;
  if (aspectRatio >= 1) {
    height = DEFAULT_MARKER_SIZE / aspectRatio;
  } else {
    width = DEFAULT_MARKER_SIZE * aspectRatio;
  }

  return clampItemToPage({
    id: uid("marker"),
    type: "marker",
    iconId: icon.id,
    label: icon.name,
    x: point.x,
    y: point.y,
    width,
    height,
    rotation: 0,
    opacity: 1,
    labelVisible: true,
  }, page);
}

function createTextItem(point) {
  return {
    id: uid("text"),
    type: "text",
    text: "双击这里可改成提示文字",
    x: point.x,
    y: point.y,
    fontSize: 30,
    fill: "#ffffff",
    stroke: "#2f2418",
    strokeWidth: 5,
  };
}

function createArrowItem(point) {
  return {
    id: uid("arrow"),
    type: "arrow",
    x1: point.x,
    y1: point.y,
    x2: point.x + 6,
    y2: point.y + 6,
    color: "#e76f51",
    strokeWidth: 7,
  };
}

function clampItemToPage(item, page) {
  if (item.type === "marker" || item.type === "text") {
    item.x = clamp(item.x, 0, page.width);
    item.y = clamp(item.y, 0, page.height);
  }
  if (item.type === "arrow") {
    item.x1 = clamp(item.x1, 0, page.width);
    item.y1 = clamp(item.y1, 0, page.height);
    item.x2 = clamp(item.x2, 0, page.width);
    item.y2 = clamp(item.y2, 0, page.height);
  }
  return item;
}

function svgPointFromEvent(event, page) {
  const rect = elements.boardSvg.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return null;
  }
  const x = ((event.clientX - rect.left) / rect.width) * page.width;
  const y = ((event.clientY - rect.top) / rect.height) * page.height;
  return {
    x: clamp(x, 0, page.width),
    y: clamp(y, 0, page.height),
  };
}

function updatePageField(target, { live = false } = {}) {
  const page = getCurrentPage();
  if (!page) {
    return;
  }
  const field = target.getAttribute("data-page-field");
  if (!field) {
    return;
  }

  if (field === "name") {
    page.name = target.value || "未命名页面";
  }
  if (field === "width") {
    page.width = clamp(Number(target.value) || page.width, 256, 8000);
  }
  if (field === "height") {
    page.height = clamp(Number(target.value) || page.height, 256, 8000);
  }

  page.items = page.items.map((item) => clampItemToPage(item, page));
  persistProject();
  if (live) {
    renderPages();
    renderStage();
    renderStatus();
    return;
  }
  render();
}

function updateSelectedItemField(target, { live = false } = {}) {
  const item = getSelectedItem();
  const page = getCurrentPage();
  if (!item || !page) {
    return;
  }
  const field = target.getAttribute("data-item-field");
  if (!field) {
    return;
  }

  const numberFields = new Set([
    "x",
    "y",
    "width",
    "height",
    "rotation",
    "opacity",
    "fontSize",
    "strokeWidth",
    "x1",
    "y1",
    "x2",
    "y2",
  ]);

  let value;
  if (target instanceof HTMLInputElement && target.type === "checkbox") {
    value = target.checked;
  } else if (numberFields.has(field)) {
    value = Number(target.value);
  } else {
    value = target.value;
  }

  item[field] = value;

  if (item.type === "marker") {
    item.width = clamp(Number(item.width) || DEFAULT_MARKER_SIZE, 12, 600);
    item.height = clamp(Number(item.height) || DEFAULT_MARKER_SIZE, 12, 600);
    item.opacity = clamp(Number(item.opacity) || 1, 0.1, 1);
    item.rotation = clamp(Number(item.rotation) || 0, -180, 180);
    item.x = clamp(Number(item.x) || 0, 0, page.width);
    item.y = clamp(Number(item.y) || 0, 0, page.height);
  }

  if (item.type === "text") {
    item.fontSize = clamp(Number(item.fontSize) || 24, 10, 180);
    item.strokeWidth = clamp(Number(item.strokeWidth) || 0, 0, 24);
    item.x = clamp(Number(item.x) || 0, 0, page.width);
    item.y = clamp(Number(item.y) || 0, 0, page.height);
  }

  if (item.type === "arrow") {
    item.strokeWidth = clamp(Number(item.strokeWidth) || 1, 1, 40);
    item.x1 = clamp(Number(item.x1) || 0, 0, page.width);
    item.y1 = clamp(Number(item.y1) || 0, 0, page.height);
    item.x2 = clamp(Number(item.x2) || 0, 0, page.width);
    item.y2 = clamp(Number(item.y2) || 0, 0, page.height);
  }

  persistProject();
  renderStage();
  renderStatus();
  if (!live) {
    renderInspector();
  }
}

function render() {
  renderPages();
  renderIconLibrary();
  renderToolbar();
  renderZoom();
  renderStage();
  renderInspector();
  renderStatus();
}

function renderPages() {
  if (!state.pages.length) {
    elements.pageList.innerHTML = '<div class="empty-state">暂无页面。</div>';
    return;
  }

  elements.pageList.innerHTML = state.pages.map((page) => {
    const backgroundName = page.background ? page.background.name : "未导入地图";
    const isActive = page.id === state.currentPageId ? "active" : "";
    return `
      <div class="page-card ${isActive}">
        <button type="button" data-page-id="${page.id}">
          <span class="page-title">${escapeHtml(page.name)}</span>
          <span class="page-meta">${page.width} × ${page.height}</span>
          <span class="page-meta">${escapeHtml(backgroundName)}</span>
        </button>
      </div>
    `;
  }).join("");
}

function renderIconLibrary() {
  if (!state.icons.length) {
    elements.iconLibrary.innerHTML = `
      <div class="empty-state">
        先导入本地图片作为图标。文件名会自动成为默认图标名，你也可以随时改名。
      </div>
    `;
    return;
  }

  elements.iconLibrary.innerHTML = state.icons.map((icon) => {
    const isActive = icon.id === state.activeIconId && state.activeTool === "marker" ? "active" : "";
    return `
      <div class="icon-card ${isActive}">
        <div class="icon-card-head">
          <button type="button" class="inline-action" data-icon-rename="${icon.id}">改名</button>
        </div>
        <button type="button" class="icon-card-button" data-icon-id="${icon.id}">
          <img class="icon-grid-thumb" src="${icon.dataUrl}" alt="${escapeAttr(icon.name)}">
          <div>
            <span class="icon-title">${escapeHtml(icon.name)}</span>
            <span class="icon-meta">${icon.width} × ${icon.height}</span>
          </div>
        </button>
      </div>
    `;
  }).join("");
}

function renderToolbar() {
  elements.toolButtons.forEach((button) => {
    const isActive = button.dataset.tool === state.activeTool;
    button.classList.toggle("active", isActive);
  });
}

function renderZoom() {
  elements.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
}

function renderStage() {
  const page = getCurrentPage();
  if (!page) {
    elements.boardSvg.innerHTML = "";
    return;
  }

  elements.boardSvg.setAttribute("viewBox", `0 0 ${page.width} ${page.height}`);
  elements.boardSvg.setAttribute("width", String(Math.round(page.width * state.zoom)));
  elements.boardSvg.setAttribute("height", String(Math.round(page.height * state.zoom)));

  const itemsMarkup = page.items
    .map((item) => renderItemMarkup(item, { showSelection: true }))
    .join("");

  elements.boardSvg.innerHTML = `
    <rect class="board-empty" x="0" y="0" width="${page.width}" height="${page.height}"></rect>
    ${page.background ? `<image href="${page.background.dataUrl}" x="0" y="0" width="${page.width}" height="${page.height}" preserveAspectRatio="none"></image>` : ""}
    ${itemsMarkup}
    <rect class="board-frame" x="1" y="1" width="${page.width - 2}" height="${page.height - 2}"></rect>
  `;
}

function renderItemMarkup(item, options = {}) {
  const { showSelection = true } = options;
  if (item.type === "marker") {
    return renderMarker(item, showSelection);
  }
  if (item.type === "text") {
    return renderTextItem(item, showSelection);
  }
  if (item.type === "arrow") {
    return renderArrow(item, showSelection);
  }
  return "";
}

function renderMarker(item, showSelection) {
  const icon = getIcon(item.iconId);
  if (!icon) {
    return "";
  }
  const selected = showSelection && state.selectedItemId === item.id;
  const x = item.x - item.width / 2;
  const y = item.y - item.height / 2;
  const labelMarkup = item.labelVisible && item.label
    ? `<text class="marker-label" x="${item.x}" y="${item.y + item.height / 2 + 26}" text-anchor="middle" font-size="24">${escapeHtml(item.label)}</text>`
    : "";

  return `
    <g data-item-id="${item.id}" data-item-type="marker">
      <image href="${icon.dataUrl}" x="${x}" y="${y}" width="${item.width}" height="${item.height}"
        opacity="${item.opacity}" transform="rotate(${item.rotation} ${item.x} ${item.y})"></image>
      ${labelMarkup}
      ${selected ? `<rect class="selection-box" x="${x - 8}" y="${y - 8}" width="${item.width + 16}" height="${item.height + 16}"></rect>` : ""}
    </g>
  `;
}

function renderTextItem(item, showSelection) {
  const selected = showSelection && state.selectedItemId === item.id;
  const lines = (item.text || "").split("\n");
  const lineHeight = item.fontSize * 1.18;
  const width = Math.max(...lines.map((line) => line.length), 1) * item.fontSize * 0.62;
  const height = Math.max(lines.length, 1) * lineHeight;
  const tspans = lines.map((line, index) => {
    const dy = index === 0 ? 0 : lineHeight;
    return `<tspan x="${item.x}" dy="${dy}">${escapeHtml(line || " ")}</tspan>`;
  }).join("");

  return `
    <g data-item-id="${item.id}" data-item-type="text">
      <rect class="text-hitbox" pointer-events="all" x="${item.x - 10}" y="${item.y - item.fontSize}" width="${width + 20}" height="${height + 16}"></rect>
      <text x="${item.x}" y="${item.y}" fill="${item.fill}" stroke="${item.stroke}" stroke-width="${item.strokeWidth}"
        stroke-linejoin="round" paint-order="stroke" font-size="${item.fontSize}" font-weight="700">
        ${tspans}
      </text>
      ${selected ? `<rect class="selection-box" x="${item.x - 10}" y="${item.y - item.fontSize}" width="${width + 20}" height="${height + 16}"></rect>` : ""}
    </g>
  `;
}

function renderArrow(item, showSelection) {
  const selected = showSelection && state.selectedItemId === item.id;
  const arrowHead = buildArrowHead(item);

  return `
    <g data-item-id="${item.id}" data-item-type="arrow">
      <line x1="${item.x1}" y1="${item.y1}" x2="${item.x2}" y2="${item.y2}"
        stroke="transparent" stroke-width="${item.strokeWidth + 18}" stroke-linecap="round" pointer-events="stroke"></line>
      <line x1="${item.x1}" y1="${item.y1}" x2="${item.x2}" y2="${item.y2}"
        stroke="${item.color}" stroke-width="${item.strokeWidth}" stroke-linecap="round"></line>
      <polygon points="${arrowHead}" fill="${item.color}"></polygon>
      ${selected ? `
        <circle class="selection-handle" data-handle="start" cx="${item.x1}" cy="${item.y1}" r="9"></circle>
        <circle class="selection-handle" data-handle="end" cx="${item.x2}" cy="${item.y2}" r="9"></circle>
      ` : ""}
    </g>
  `;
}

function buildArrowHead(item) {
  const dx = item.x2 - item.x1;
  const dy = item.y2 - item.y1;
  const length = Math.max(Math.sqrt((dx * dx) + (dy * dy)), 1);
  const ux = dx / length;
  const uy = dy / length;
  const size = Math.max(item.strokeWidth * 2.2, 16);
  const baseX = item.x2 - ux * size;
  const baseY = item.y2 - uy * size;
  const normalX = -uy;
  const normalY = ux;
  const leftX = baseX + normalX * size * 0.58;
  const leftY = baseY + normalY * size * 0.58;
  const rightX = baseX - normalX * size * 0.58;
  const rightY = baseY - normalY * size * 0.58;
  return `${item.x2},${item.y2} ${leftX},${leftY} ${rightX},${rightY}`;
}

function renderInspector() {
  const page = getCurrentPage();
  const item = getSelectedItem();

  if (!page) {
    elements.inspector.innerHTML = '<div class="empty-state">暂无可编辑内容。</div>';
    return;
  }

  if (!item) {
    elements.inspector.innerHTML = renderPageInspector(page);
    return;
  }

  if (item.type === "marker") {
    elements.inspector.innerHTML = renderMarkerInspector(item);
    return;
  }
  if (item.type === "text") {
    elements.inspector.innerHTML = renderTextInspector(item);
    return;
  }
  if (item.type === "arrow") {
    elements.inspector.innerHTML = renderArrowInspector(item);
  }
}

function renderPageInspector(page) {
  return `
    <div class="inspector-group">
      <p class="inspector-title">当前页面</p>
      <label class="field">
        <span>页面名称</span>
        <input data-page-field="name" type="text" value="${escapeAttr(page.name)}">
      </label>
      <div class="field-row">
        <label class="field">
          <span>宽度</span>
          <input data-page-field="width" type="number" min="256" max="8000" value="${page.width}">
        </label>
        <label class="field">
          <span>高度</span>
          <input data-page-field="height" type="number" min="256" max="8000" value="${page.height}">
        </label>
      </div>
      <div class="muted">背景：${escapeHtml(page.background?.name || "未导入地图")}</div>
    </div>
    <div class="inspector-group">
      <p class="inspector-title">操作提示</p>
      <div class="empty-state">
        选择工具后直接在地图上点击即可添加文字或箭头；拖动任意元素可以快速改位置。
      </div>
    </div>
  `;
}

function renderMarkerInspector(item) {
  const icon = getIcon(item.iconId);
  return `
    <div class="inspector-group">
      <p class="inspector-title">图标标记</p>
      <div class="muted">来源图标：${escapeHtml(icon?.name || "已丢失")}</div>
      <label class="field">
        <span>标记名称</span>
        <input data-item-field="label" type="text" value="${escapeAttr(item.label || "")}">
      </label>
      <div class="field-row">
        <label class="field">
          <span>X</span>
          <input data-item-field="x" type="number" value="${round(item.x)}">
        </label>
        <label class="field">
          <span>Y</span>
          <input data-item-field="y" type="number" value="${round(item.y)}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>宽度</span>
          <input data-item-field="width" type="number" min="12" max="600" value="${round(item.width)}">
        </label>
        <label class="field">
          <span>高度</span>
          <input data-item-field="height" type="number" min="12" max="600" value="${round(item.height)}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>旋转</span>
          <input data-item-field="rotation" type="number" min="-180" max="180" value="${round(item.rotation)}">
        </label>
        <label class="field">
          <span>透明度（0-1）</span>
          <input data-item-field="opacity" type="number" min="0.1" max="1" step="0.05" value="${item.opacity}">
        </label>
      </div>
      <label class="field checkbox-row">
        <span>显示名称</span>
        <input data-item-field="labelVisible" type="checkbox" ${item.labelVisible ? "checked" : ""}>
      </label>
    </div>
  `;
}

function renderTextInspector(item) {
  return `
    <div class="inspector-group">
      <p class="inspector-title">文字标记</p>
      <label class="field">
        <span>内容</span>
        <textarea data-item-field="text">${escapeHtml(item.text || "")}</textarea>
      </label>
      <div class="field-row">
        <label class="field">
          <span>X</span>
          <input data-item-field="x" type="number" value="${round(item.x)}">
        </label>
        <label class="field">
          <span>Y</span>
          <input data-item-field="y" type="number" value="${round(item.y)}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>字号</span>
          <input data-item-field="fontSize" type="number" min="10" max="180" value="${round(item.fontSize)}">
        </label>
        <label class="field">
          <span>描边宽度</span>
          <input data-item-field="strokeWidth" type="number" min="0" max="24" value="${round(item.strokeWidth)}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>文字颜色</span>
          <input data-item-field="fill" type="color" value="${item.fill}">
        </label>
        <label class="field">
          <span>描边颜色</span>
          <input data-item-field="stroke" type="color" value="${item.stroke}">
        </label>
      </div>
    </div>
  `;
}

function renderArrowInspector(item) {
  return `
    <div class="inspector-group">
      <p class="inspector-title">箭头标记</p>
      <div class="field-row">
        <label class="field">
          <span>起点 X</span>
          <input data-item-field="x1" type="number" value="${round(item.x1)}">
        </label>
        <label class="field">
          <span>起点 Y</span>
          <input data-item-field="y1" type="number" value="${round(item.y1)}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>终点 X</span>
          <input data-item-field="x2" type="number" value="${round(item.x2)}">
        </label>
        <label class="field">
          <span>终点 Y</span>
          <input data-item-field="y2" type="number" value="${round(item.y2)}">
        </label>
      </div>
      <div class="field-row">
        <label class="field">
          <span>颜色</span>
          <input data-item-field="color" type="color" value="${item.color}">
        </label>
        <label class="field">
          <span>粗细</span>
          <input data-item-field="strokeWidth" type="number" min="1" max="40" value="${round(item.strokeWidth)}">
        </label>
      </div>
    </div>
  `;
}

function renderStatus() {
  const page = getCurrentPage();
  const item = getSelectedItem();
  const icon = getIcon(state.activeIconId);
  let modeText = "选择";
  if (state.activeTool === "marker") {
    modeText = icon ? `放置图标：${icon.name}` : "放置图标";
  }
  if (state.activeTool === "text") {
    modeText = "添加文字";
  }
  if (state.activeTool === "arrow") {
    modeText = "绘制箭头";
  }

  const selectedText = item ? `已选中：${describeItem(item)}` : "未选中元素";
  const pageText = page ? `${page.name}（${page.items.length} 个元素）` : "暂无页面";
  elements.statusText.textContent = `${pageText} ｜ 当前工具：${modeText} ｜ ${selectedText}`;
}

function describeItem(item) {
  if (item.type === "marker") {
    return item.label || "图标";
  }
  if (item.type === "text") {
    return "文字";
  }
  if (item.type === "arrow") {
    return "箭头";
  }
  return "元素";
}

function setStatus(message) {
  elements.statusText.textContent = message;
}

function commit(message, rerender = true) {
  persistProject();
  if (rerender) {
    render();
  } else {
    renderStage();
    renderInspector();
    renderStatus();
  }
  state.savedSnapshot = message;
}

function persistProject() {
  const payload = {
    version: STORAGE_VERSION,
    icons: state.icons,
    pages: state.pages,
    currentPageId: state.currentPageId,
    selectedItemId: state.selectedItemId,
    activeTool: state.activeTool,
    activeIconId: state.activeIconId,
    zoom: state.zoom,
  };
  try {
    window.localStorage.setItem("icon-map-studio", JSON.stringify(payload));
  } catch (error) {
    console.warn("保存到本地浏览器失败：", error);
  }
}

function restoreProject() {
  try {
    const raw = window.localStorage.getItem("icon-map-studio");
    if (!raw) {
      return false;
    }
    const payload = JSON.parse(raw);
    if (!payload || payload.version !== STORAGE_VERSION) {
      return false;
    }
    state.icons = Array.isArray(payload.icons) ? payload.icons : [];
    state.pages = Array.isArray(payload.pages) && payload.pages.length ? payload.pages : [createBlankPage("页面 1")];
    state.currentPageId = state.pages.some((page) => page.id === payload.currentPageId)
      ? payload.currentPageId
      : state.pages[0].id;
    state.selectedItemId = payload.selectedItemId || null;
    state.activeTool = payload.activeTool || "select";
    state.activeIconId = payload.activeIconId || state.icons[0]?.id || null;
    state.zoom = clamp(payload.zoom || 1, 0.1, 3);
    return true;
  } catch (error) {
    console.warn("恢复项目失败：", error);
    return false;
  }
}

async function exportCurrentPage() {
  const page = getCurrentPage();
  if (!page) {
    return;
  }

  const svgMarkup = buildExportSvg(page);
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  try {
    const image = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = page.width;
    canvas.height = page.height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, page.width, page.height);
    const pngBlob = await canvasToBlob(canvas, "image/png");
    downloadBlob(pngBlob, `${sanitizeFileName(page.name || "map-page")}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function buildExportSvg(page) {
  const itemsMarkup = page.items
    .map((item) => renderItemMarkup(item, { showSelection: false }))
    .join("");
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}" viewBox="0 0 ${page.width} ${page.height}">
      <rect x="0" y="0" width="${page.width}" height="${page.height}" fill="#f2ebdf"></rect>
      ${page.background ? `<image href="${page.background.dataUrl}" x="0" y="0" width="${page.width}" height="${page.height}" preserveAspectRatio="none"></image>` : ""}
      ${itemsMarkup}
    </svg>
  `;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function canvasToBlob(canvas, type) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Canvas export failed"));
        return;
      }
      resolve(blob);
    }, type);
  });
}

function downloadBlob(blob, fileName) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileName(name) {
  return name.replace(/[\\/:*?"<>|]+/g, "_");
}

function arrowLength(item) {
  const dx = item.x2 - item.x1;
  const dy = item.y2 - item.y1;
  return Math.sqrt((dx * dx) + (dy * dy));
}

function round(value) {
  return Math.round(Number(value) || 0);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(text) {
  return escapeHtml(text);
}
