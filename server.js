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

app.post('/transmit', upload.single('audio'), (req, res) => {
    console.log("Converting audio to memory buffer...");
    let audioBuffer = Buffer.alloc(0);

    const stream = ffmpeg(req.file.path)
        .toFormat('u8') // Unsigned 8-bit
        .audioChannels(1)
        .audioFrequency(8000) // 8kHz
        .pipe();

    // 1. Collect all audio data into memory first
    stream.on('data', (chunk) => {
        audioBuffer = Buffer.concat([audioBuffer, chunk]);
    });

    // 2. Once converted, drip-feed it to the Arduino
    stream.on('end', () => {
        console.log(`Conversion done. Sending ${audioBuffer.length} bytes to Arduino...`);
        let offset = 0;
        
        // Arduino's serial buffer holds 64 bytes max. 
        // Sending 40 bytes every 5 milliseconds equals exactly 8000 bytes per second.
        const chunkSize = 40; 
        
        const interval = setInterval(() => {
            if (offset >= audioBuffer.length) {
                clearInterval(interval);
                console.log("Transmission finished.");
                return;
            }
            const end = Math.min(offset + chunkSize, audioBuffer.length);
            port.write(audioBuffer.slice(offset, end));
            offset += chunkSize;
        }, 5); 
        
        res.send("Transmission started!");
    });
});

app.listen(3000, () => console.log('Ready at http://localhost:3000'));