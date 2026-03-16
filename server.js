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

    stream.on('data', (chunk) => {
        audioBuffer = Buffer.concat([audioBuffer, chunk]);
    });

    stream.on('end', () => {
        console.log(`Conversion done. Sending ${audioBuffer.length} bytes to Arduino...`);
        let offset = 0;
        const startTime = Date.now();
        
        // Run a high-speed loop to calculate exactly what should be sent based on the real clock
        const interval = setInterval(() => {
            const elapsedTimeInSeconds = (Date.now() - startTime) / 1000;
            const targetOffset = Math.floor(elapsedTimeInSeconds * 8000); 
            
            let bytesToSend = targetOffset - offset;
            
            // Cap at 40 bytes to ensure we never overflow the Arduino's 64-byte hardware buffer
            if (bytesToSend > 40) bytesToSend = 40; 

            if (bytesToSend > 0 && offset < audioBuffer.length) {
                const end = Math.min(offset + bytesToSend, audioBuffer.length);
                port.write(audioBuffer.slice(offset, end));
                offset = end;
            }

            if (offset >= audioBuffer.length) {
                clearInterval(interval);
                console.log("Transmission finished.");
            }
        }, 2); // Check every 2 milliseconds
        
        res.send("Transmission started!");
    });
});

app.listen(3000, () => console.log('Ready at http://localhost:3000'));