'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  /**
   * Open a native file picker and return absolute paths of chosen audio files.
   * @returns {Promise<string[]>}
   */
  pickAudioFiles: () => ipcRenderer.invoke('dialog:openAudioFiles'),

  /**
   * Read a local audio file as bytes so the renderer can decode it. Goes through
   * main, which only permits paths the native picker actually returned.
   * @param {string} filePath
   * @returns {Promise<{name: string, bytes: Uint8Array}>}
   */
  readAudioFile: (filePath) => ipcRenderer.invoke('file:readAudio', filePath),

  /**
   * Discover Sonos rooms on the local network.
   * @returns {Promise<Array<{id:string, ip:string, roomName:string, model:string, location:string}>>}
   */
  discoverSonos: () => ipcRenderer.invoke('sonos:discover'),

  /** Start streaming our live feed to the given rooms (first = group coordinator). */
  sonosPlay: (rooms) => ipcRenderer.invoke('sonos:play', rooms),

  /** Stop playback on the given rooms. */
  sonosStop: (rooms) => ipcRenderer.invoke('sonos:stop', rooms),

  /** Push a chunk of 16-bit stereo PCM to the live stream. */
  sendSonosPcm: (arrayBuffer) => ipcRenderer.send('sonos:pcm', arrayBuffer),

  /** Set a Sonos room's volume (0–100). */
  sonosSetVolume: (ip, volume) => ipcRenderer.invoke('sonos:volume', { ip, volume }),

  /** Set a Sonos room's bass (-10…+10). */
  sonosSetBass: (ip, bass) => ipcRenderer.invoke('sonos:bass', { ip, bass }),

  /**
   * Discover AirPlay receivers (Apple TV, AirPlay-2 TVs, HomePods) on the LAN.
   * @returns {Promise<Array<{id:string, name:string, host:string, port:number, txt:string[], airplay2:boolean, model:string}>>}
   */
  discoverAirPlay: () => ipcRenderer.invoke('airplay:discover'),

  /** Start streaming our live feed to the given AirPlay receivers. */
  airplayPlay: (receivers) => ipcRenderer.invoke('airplay:play', receivers),

  /** Stop the given AirPlay receivers (by `host:port` key); stops all if empty. */
  airplayStop: (keys) => ipcRenderer.invoke('airplay:stop', keys),

  /** Push a chunk of 16-bit stereo PCM to the AirPlay stream. */
  sendAirPlayPcm: (arrayBuffer) => ipcRenderer.send('airplay:pcm', arrayBuffer),

  /** Set an AirPlay receiver's volume (0–100), keyed by `host:port`. */
  airplaySetVolume: (key, volume) => ipcRenderer.invoke('airplay:volume', { key, volume }),

  /** Send the on-screen PIN for a receiver that requires pairing. */
  airplaySendPasscode: (key, passcode) => ipcRenderer.invoke('airplay:passcode', { key, passcode }),

  // ---- Visualizer casting (to a second display / AirPlay-extended TV) ----
  /** List connected displays: [{ id, label, primary, width, height }]. */
  listDisplays: () => ipcRenderer.invoke('viz:displays'),
  /** Open the fullscreen visualizer window on the given display (or the first external). */
  castVizStart: (displayId) => ipcRenderer.invoke('viz:cast-start', displayId),
  /** Close the visualizer window. */
  castVizStop: () => ipcRenderer.invoke('viz:cast-stop'),
  /** Push a spectrum frame (Uint8Array) to the visualizer window. */
  sendVizFrame: (bytes) => ipcRenderer.send('viz:frame', bytes),
  /** (TV window) receive spectrum frames. Returns an unsubscribe fn. */
  onVizFrame: (cb) => {
    const handler = (_e, bytes) => cb(bytes);
    ipcRenderer.on('viz:frame', handler);
    return () => ipcRenderer.removeListener('viz:frame', handler);
  },
  /** (host window) learn when the cast window closes. Returns an unsubscribe fn. */
  onCastState: (cb) => {
    const handler = (_e, state) => cb(state);
    ipcRenderer.on('viz:cast-state', handler);
    return () => ipcRenderer.removeListener('viz:cast-state', handler);
  },

  /**
   * Listen for AirPlay device status updates (ready / playing / stopped /
   * need_password / pair_failed / pair_success / error).
   * @param {(payload:{key:string, status:string, desc:string}) => void} cb
   */
  onAirPlayStatus: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('airplay:status', handler);
    return () => ipcRenderer.removeListener('airplay:status', handler);
  },
});
