const byId = id => document.getElementById(id);
const flower = byId('flower'), camera = byId('camera'), slider = byId('range');
const button = byId('toggle'), statusLine = byId('status');
let target = 1, progress = 1, last = performance.now(), generation = 0, stream, detector;
const clamp = value => Math.max(0, Math.min(1, value));
let displayedFrame = 119;
let requestedFrame = 119;
let loadingFrame = false;
async function showFrame(index) {
  requestedFrame = index;
  if (loadingFrame || index === displayedFrame) return;
  loadingFrame = true;
  try {
    const image = new Image();
    image.src = flowerFrames[index];
    await image.decode();
    flower.src = image.src;
    displayedFrame = index;
  } catch {
    statusLine.textContent = '花朵画面加载失败，请刷新后重试。';
  } finally {
    loadingFrame = false;
  }
  if (requestedFrame !== index) showFrame(requestedFrame);
}
function animate(now) {
  const dt = Math.min(80, now - last);
  last = now;
  progress += (target - progress) * (1 - Math.exp(-dt / 85));
  if (Math.abs(target - progress) < .001) progress = target;
  showFrame(Math.round(progress * 119));
  slider.value = Math.round(progress * 1000);
  byId('percent').textContent = Math.round(progress * 100) + '%';
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
let manualUntil = 0;
slider.oninput = () => { target = progress = Number(slider.value)/1000; manualUntil = performance.now()+700; };
const preview = byId('preview');
const feedback = byId('feedback');
const pen = feedback.getContext('2d');
function drawPreview(image, hand) {
  if (!preview.open || preview.hidden || !camera.videoWidth) return;
  if (feedback.width !== camera.videoWidth || feedback.height !== camera.videoHeight) {
    feedback.width = camera.videoWidth;
    feedback.height = camera.videoHeight;
  }
  const {width, height} = feedback;
  pen.drawImage(image, 0, 0, width, height);
  if (!hand) return;
  const tips = [hand[4], hand[8]];
  pen.beginPath();
  pen.moveTo(tips[0].x * width, tips[0].y * height);
  pen.lineTo(tips[1].x * width, tips[1].y * height);
  pen.lineWidth = width / 185;
  pen.strokeStyle = '#fff7e9';
  pen.stroke();
  for (const tip of tips) {
    pen.beginPath();
    pen.arc(tip.x * width, tip.y * height, width / 90, 0, Math.PI * 2);
    pen.fillStyle = '#884559';
    pen.fill();
    pen.stroke();
  }
}
function updateHand(result) {
  const hand = result.multiHandLandmarks?.[0];
  drawPreview(result.image || camera, hand);
  statusLine.textContent = hand ? '已识别手部' : '请将一只手完整放入镜头内';
  if (!hand || performance.now()<manualUntil) return;
  const dist = (a,b) => Math.hypot((hand[a].x-hand[b].x)*camera.videoWidth,(hand[a].y-hand[b].y)*camera.videoHeight);
  const palm = Math.max(dist(0,9),dist(5,17),1);
  const next = clamp((dist(4,8)/palm-.09)/1.12);
  if (next===0 || next===1 || Math.abs(next-target)>.012) target=next;
}
async function stop(message) {
  generation++;
  preview.hidden = true;
  pen.clearRect(0, 0, feedback.width, feedback.height);
  stream?.getTracks().forEach(track=>track.stop());
  stream=null; camera.srcObject=null;
  button.textContent='开启手势控制'; statusLine.textContent=message;
}
button.onclick = async () => {
  if (stream) { await stop(''); return; }
  const token=++generation;
  button.disabled=true;
  try {
    statusLine.textContent='正在开启摄像头…';
    stream=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480}},audio:false});
    camera.srcObject=stream; await camera.play();
    preview.open = true;
    preview.hidden = false;
    drawPreview(camera);
    if (!detector) {
      detector=new Hands({locateFile:file=>new URL('assets/'+file, document.baseURI).href});
      detector.setOptions({maxNumHands:1,modelComplexity:0,minDetectionConfidence:.65,minTrackingConfidence:.65});
    }
    detector.onResults(result=>{if(token===generation)updateHand(result)});
    button.textContent='关闭手势控制';statusLine.textContent='正在加载手势识别…';
    let previous=-1;
    while(token===generation) {
      if(camera.readyState>=2 && camera.currentTime!==previous){
        previous=camera.currentTime; await detector.send({image:camera});
        button.disabled=false;
      }
      await new Promise(requestAnimationFrame);
    }
  } catch(error) {
    if(token===generation) await stop(error.name==='NotAllowedError'?'摄像头权限未开启，请允许访问后重试。':'摄像头或识别组件不可用，可重试或拖动滑杆。');
  } finally {button.disabled=false;}
};
window.addEventListener('pagehide',()=>stop('摄像头关闭'));
