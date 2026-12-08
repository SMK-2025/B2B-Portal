// Host compatibility test, not a capacity or browser end-to-end video test.
// No portal credentials, member data, public listeners or external media traffic.
import assert from "node:assert/strict";
import { createWorker } from "mediasoup";

const timeout = setTimeout(() => { console.error("Video worker probe timed out"); process.exit(1); }, 30_000);
let worker;
try {
  worker = await createWorker({logLevel:"error"});
  worker.on("died", () => { console.error("Video worker terminated unexpectedly"); process.exit(1); });
  const mediaCodecs = [
    {kind:"audio",mimeType:"audio/opus",clockRate:48000,channels:2},
    {kind:"video",mimeType:"video/VP8",clockRate:90000},
  ];
  const first = await worker.createRouter({mediaCodecs});
  const second = await worker.createRouter({mediaCodecs});
  assert.notEqual(first.id,second.id);
  for (const router of [first,second]) {
    const transport = await router.createWebRtcTransport({
      listenInfos:[{protocol:"udp",ip:"127.0.0.1"}],
      enableUdp:true,enableTcp:false,
    });
    assert.ok(transport.iceCandidates.length);
    assert.ok(transport.iceCandidates.every(candidate=>candidate.ip==="127.0.0.1"));
    assert.ok(transport.dtlsParameters.fingerprints.length);
    assert.ok(router.rtpCapabilities.codecs.some(codec=>codec.mimeType==="audio/opus"));
    assert.ok(router.rtpCapabilities.codecs.some(codec=>codec.mimeType==="video/VP8"));
    transport.close();
    assert.equal(transport.closed,true);
    router.close();
  }
  console.log(JSON.stringify({workerStarted:true,isolatedRouters:2,webRtcTransports:2,
    dtlsFingerprints:true,audioVideoCapabilities:true,loopbackOnly:true,
    browserMediaTested:false,capacityTested:false}));
} finally {
  worker?.close();
  clearTimeout(timeout);
}
