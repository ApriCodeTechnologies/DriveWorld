// Values every material and system reads each frame.
export const frame = { time: 0, wet: 0, rain: 0, night: 0, sunY: 1, lampOn: 0, cloud: 0.3 };
export const assetUrl = (p: string) => new URL(p, document.baseURI).href;
