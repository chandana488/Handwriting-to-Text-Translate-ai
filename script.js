// DOM Elements
const tabs = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const previewImage = document.getElementById('preview-image');
const removeImageBtn = document.getElementById('remove-image-btn');
const uploadContent = document.querySelector('.upload-content');
const convertBtn = document.getElementById('convert-btn');
const outputText = document.getElementById('output-text');
const copyBtn = document.getElementById('copy-btn');
const loader = document.getElementById('loader');
const statusText = document.getElementById('status-text');
const confidenceScore = document.getElementById('confidence-score');
const confidenceValue = confidenceScore.querySelector('span');

// Canvas Elements
const canvas = document.getElementById('drawing-canvas');
const ctx = canvas.getContext('2d');
const toolBtns = document.querySelectorAll('.tool-btn');
const clearBtn = document.getElementById('tool-clear');

// State
let currentTab = 'upload';
let worker = null;
let isDrawing = false;
let currentTool = 'pen'; // 'pen' or 'eraser'
let lastX = 0;
let lastY = 0;

// ==========================================
// Initialization
// ==========================================
async function init() {
    setupTabs();
    setupFileUpload();
    setupCanvas();
    setupOCR();
    setupActions();
}

// Initialize Tesseract Worker
async function setupOCR() {
    try {
        worker = await Tesseract.createWorker('eng');
        console.log('Tesseract worker initialized');
    } catch (err) {
        console.error('Failed to initialize Tesseract:', err);
    }
}

// ==========================================
// Tabs Logic
// ==========================================
function setupTabs() {
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            // Switch Buttons
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            // Switch Content
            const target = tab.dataset.tab;
            currentTab = target;

            tabContents.forEach(c => c.classList.remove('active'));
            document.getElementById(`tab-${target}`).classList.add('active');

            // Resize canvas if switching to pad
            if (target === 'pad') {
                resizeCanvas();
            }

            validateConvertButton();
        });
    });
}

// ==========================================
// File Upload Logic
// ==========================================
function setupFileUpload() {
    // Click to upload
    dropZone.addEventListener('click', (e) => {
        if (e.target !== removeImageBtn && !e.target.closest('#remove-image-btn')) {
            fileInput.click();
        }
    });

    fileInput.addEventListener('change', handleFileSelect);

    // Drag and Drop
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');

        if (e.dataTransfer.files.length) {
            handleFile(e.dataTransfer.files[0]);
        }
    });

    // Remove Image
    removeImageBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        clearFile();
    });
}

function handleFileSelect(e) {
    if (e.target.files.length) {
        handleFile(e.target.files[0]);
    }
}

function handleFile(file) {
    if (!file.type.startsWith('image/')) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        previewImage.src = e.target.result;
        previewImage.classList.remove('hidden');
        removeImageBtn.classList.remove('hidden');
        uploadContent.classList.add('hidden');
        validateConvertButton();
    };
    reader.readAsDataURL(file);
}

function clearFile() {
    fileInput.value = '';
    previewImage.src = '';
    previewImage.classList.add('hidden');
    removeImageBtn.classList.add('hidden');
    uploadContent.classList.remove('hidden');
    validateConvertButton();
}

// ==========================================
// Canvas Logic
// ==========================================
function setupCanvas() {
    // Handle resize
    window.addEventListener('resize', resizeCanvas);

    // Mouse Events
    canvas.addEventListener('mousedown', startDrawing);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDrawing);
    canvas.addEventListener('mouseout', stopDrawing);

    // Touch Events
    canvas.addEventListener('touchstart', (e) => {
        e.preventDefault();
        const touch = e.touches[0];
        const mouseEvent = new MouseEvent('mousedown', {
            clientX: touch.clientX,
            clientY: touch.clientY
        });
        canvas.dispatchEvent(mouseEvent);
    });

    canvas.addEventListener('touchmove', (e) => {
        e.preventDefault();
        const touch = e.touches[0];
        const mouseEvent = new MouseEvent('mousemove', {
            clientX: touch.clientX,
            clientY: touch.clientY
        });
        canvas.dispatchEvent(mouseEvent);
    });

    canvas.addEventListener('touchend', () => {
        const mouseEvent = new MouseEvent('mouseup', {});
        canvas.dispatchEvent(mouseEvent);
    });

    // Tools
    toolBtns.forEach(btn => {
        if (btn.id === 'tool-clear') return;

        btn.addEventListener('click', () => {
            toolBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            if (btn.id === 'tool-pen') currentTool = 'pen';
            if (btn.id === 'tool-eraser') currentTool = 'eraser';
        });
    });

    clearBtn.addEventListener('click', clearCanvas);

    // Initial Setup
    setTimeout(resizeCanvas, 100);
}

function resizeCanvas() {
    // Save current content
    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;

    // Prevent IndexSizeError if dimensions are 0
    if (canvas.width > 0 && canvas.height > 0) {
        tempCtx.drawImage(canvas, 0, 0);
    }

    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth;
    canvas.height = parent.clientHeight;

    // Build white background (important for OCR)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Restore content? Only if we want to persist drawing across tab switches/resizes. 
    // Usually better to just reset to white for a clean slate or simplistic restore.
    // For now, let's keep it simple: resizing clears the canvas to white (common behavior in simple apps), 
    // or we could draw the temp image back. Let's try to draw back.
    if (tempCanvas.width > 0) ctx.drawImage(tempCanvas, 0, 0);

    // Reset styles
    setupCanvasStyles();
}

function clearCanvas() {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    validateConvertButton();
}

function setupCanvasStyles() {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowBlur = 0;
}

function startDrawing(e) {
    isDrawing = true;
    [lastX, lastY] = getCoordinates(e);
}

function draw(e) {
    if (!isDrawing) return;

    const [x, y] = getCoordinates(e);

    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(x, y);

    if (currentTool === 'pen') {
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 3;
    } else {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 20;
    }

    ctx.stroke();
    [lastX, lastY] = [x, y];

    // Enable convert button if we drew something
    if (currentTab === 'pad') {
        convertBtn.disabled = false;
    }
}

function stopDrawing() {
    isDrawing = false;
}

function getCoordinates(e) {
    const rect = canvas.getBoundingClientRect();
    return [
        e.clientX - rect.left,
        e.clientY - rect.top
    ];
}

// ==========================================
// Actions & OCR
// ==========================================
function setupActions() {
    convertBtn.addEventListener('click', runOCR);

    copyBtn.addEventListener('click', async () => {
        const text = outputText.value;
        if (text) {
            await navigator.clipboard.writeText(text);

            // Temporary visual feedback
            const originalIcon = copyBtn.innerHTML;
            copyBtn.innerHTML = '<i class="ph ph-check"></i>';
            setTimeout(() => {
                copyBtn.innerHTML = originalIcon;
            }, 2000);
        }
    });
}

function validateConvertButton() {
    if (currentTab === 'upload') {
        convertBtn.disabled = !previewImage.src || previewImage.classList.contains('hidden');
    } else {
        // For canvas, always enabled if valid, or we could track if it's blank.
        // Allowing it always is safer for UX to prevent "why can't I click" issues.
        convertBtn.disabled = false;
    }
}

async function runOCR() {
    let source;

    if (currentTab === 'upload') {
        source = previewImage.src;
    } else {
        if (canvas.width === 0 || canvas.height === 0) {
            console.warn('Canvas has no dimensions');
            return;
        }
        source = canvas.toDataURL('image/png');
    }

    if (!source) return;

    // UI Loading State
    loader.classList.remove('hidden');
    outputText.value = '';
    convertBtn.disabled = true;
    confidenceScore.classList.add('hidden');

    try {
        if (!worker) {
            await setupOCR();
        }

        const { data: { text, confidence } } = await worker.recognize(source);

        // Display Result
        outputText.value = text.trim();

        // Display Confidence
        confidenceValue.innerText = `${Math.round(confidence)}%`;
        confidenceScore.classList.remove('hidden');
        copyBtn.disabled = false;

    } catch (err) {
        console.error(err);
        outputText.value = "Error: Could not recognize text. Please try again.";
    } finally {
        loader.classList.add('hidden');
        convertBtn.disabled = false;
    }
}

// Start
init();
