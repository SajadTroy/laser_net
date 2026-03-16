const express = require('express');
const { SerialPort } = require('serialport');
const ffmpeg = require('fluent-ffmpeg');
const multer = require('multer');
const app = express();
const upload = multer({ dest: 'uploads/' });

const port = new SerialPort({
    path: '/dev/cu.usbmodem2017_2_251',
    baudRate: 115200
});

app.use(express.static('public'));

// --- Stream State Management ---
let streamState = {
    buffer: Buffer.alloc(0),
    offset: 0,
    interval: null,
    isPlaying: false,
    isPaused: false,
    startTime: 0,
    totalPausedTime: 0,
    pauseStartTime: 0
};

function startStreamingLoop() {
    if (streamState.interval) clearInterval(streamState.interval);

    streamState.interval = setInterval(() => {
        if (streamState.isPaused || !streamState.isPlaying) return;

        const now = Date.now();
        // Calculate real elapsed time, subtracting any time spent paused
        const elapsedTimeInSeconds = (now - streamState.startTime - streamState.totalPausedTime) / 1000;
        const targetOffset = Math.floor(elapsedTimeInSeconds * 8000);

        let bytesToSend = targetOffset - streamState.offset;

        if (bytesToSend > 40) bytesToSend = 40;

        if (bytesToSend > 0 && streamState.offset < streamState.buffer.length) {
            const end = Math.min(streamState.offset + bytesToSend, streamState.buffer.length);
            port.write(streamState.buffer.slice(streamState.offset, end));
            streamState.offset = end;
        }

        if (streamState.offset >= streamState.buffer.length) {
            clearInterval(streamState.interval);
            streamState.isPlaying = false;
            console.log("Transmission finished.");
            port.write(Buffer.from([0])); // Send silence
        }
    }, 2);
}

app.post('/transmit', upload.single('audio'), (req, res) => {
    console.log("Converting audio to memory buffer...");
    streamState.buffer = Buffer.alloc(0); // Reset buffer

    const stream = ffmpeg(req.file.path)
        .toFormat('u8')
        .audioChannels(1)
        .audioFrequency(8000)
        .pipe();

    stream.on('data', (chunk) => {
        streamState.buffer = Buffer.concat([streamState.buffer, chunk]);
    });

    stream.on('end', () => {
        console.log(`Conversion done. Ready to stream.`);

        // Reset state for new transmission
        streamState.offset = 0;
        streamState.isPlaying = true;
        streamState.isPaused = false;
        streamState.totalPausedTime = 0;
        streamState.startTime = Date.now();

        startStreamingLoop();
        res.send("Transmission started!");
    });
});

// --- New Control Endpoints ---

app.post('/pause', (req, res) => {
    if (streamState.isPlaying && !streamState.isPaused) {
        streamState.isPaused = true;
        streamState.pauseStartTime = Date.now();
        port.write(Buffer.from([0])); // Send silence byte to laser
        res.send("Paused");
    } else {
        res.send("Already paused or stopped");
    }
});

app.post('/resume', (req, res) => {
    if (streamState.isPlaying && streamState.isPaused) {
        streamState.isPaused = false;
        // Add the duration of the pause to the total paused time
        streamState.totalPausedTime += (Date.now() - streamState.pauseStartTime);
        res.send("Resumed");
    } else {
        res.send("Not paused");
    }
});

app.post('/reset', (req, res) => {
    streamState.isPlaying = false;
    streamState.isPaused = false;
    if (streamState.interval) clearInterval(streamState.interval);
    streamState.offset = 0;
    port.write(Buffer.from([0])); // Send silence byte to laser
    res.send("Reset");
});

// --- Status Endpoint for Page Refresh ---
app.get('/status', (req, res) => {
    res.json({
        isPlaying: streamState.isPlaying,
        isPaused: streamState.isPaused
    });
});

app.listen(3000, '0.0.0.0', () => console.log('Ready at http://localhost:3000'));