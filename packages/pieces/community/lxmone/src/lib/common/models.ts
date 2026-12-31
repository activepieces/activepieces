export interface LxmoneModelOption {
  label: string;
  value: string;
  description: string;
}

export const LIVE_VIDEO_MODELS: readonly LxmoneModelOption[] = [
  {
    label: 'Seedance 2.6 Flash (seedance-2.6-flash)',
    value: 'seedance-2.6-flash',
    description: 'Fast multimodal video generation, billed per second',
  },
  {
    label: 'Seedance 2.6 Official Relay (seedance-2.6-g)',
    value: 'seedance-2.6-g',
    description: 'Up to 4K video generation with reference images, videos, and audio',
  },
  {
    label: 'Seedance 2.6 Flash Flat (seedance-2.6-flash-t)',
    value: 'seedance-2.6-flash-t',
    description: 'Flat per-request 480p/720p fast video generation',
  },
  {
    label: 'Seedance 2.6 Flat (seedance-2.6-t)',
    value: 'seedance-2.6-t',
    description: 'Flat per-request 720p/1080p multimodal video generation',
  },
  {
    label: 'Wan 3.0 Video (wan3.0-video)',
    value: 'wan3.0-video',
    description: 'Multimodal video generation (480p/720p/1080p), billed per second',
  },
  {
    label: 'Wan 3.0 Fixed (wan3.0-fixed)',
    value: 'wan3.0-fixed',
    description: 'Flat per-request 720p/1080p Wan 3.0 video generation',
  },
  {
    label: 'Kling 4.5 Preview (kling-4.5-preview)',
    value: 'kling-4.5-preview',
    description: '10-45s video generation with optional first/last frame references',
  },
  {
    label: 'PixVerse v7 (pixverse-v7)',
    value: 'pixverse-v7',
    description: 'Creative text-to-video and image-to-video generation',
  },
  {
    label: 'HappyWan (happywan)',
    value: 'happywan',
    description: '4-45s multimodal video generation across 480p/720p/1080p',
  },
  {
    label: 'MiniMax H3 8s (minimax-h3-8s)',
    value: 'minimax-h3-8s',
    description: 'Flat per-request 8-second MiniMax H3 clip',
  },
  {
    label: 'MiniMax H3 15s (minimax-h3-15s)',
    value: 'minimax-h3-15s',
    description: 'Flat per-request 15-second MiniMax H3 clip',
  },
  {
    label: 'MiniMax H3 30s (minimax-h3-30s)',
    value: 'minimax-h3-30s',
    description: 'Flat per-request 30-second MiniMax H3 clip',
  },
];

export const LIVE_IMAGE_MODELS: readonly LxmoneModelOption[] = [
  {
    label: 'Seedream 5.5 (seedream-5.5)',
    value: 'seedream-5.5',
    description: '1080p and 2K image generation across 6 aspect ratios',
  },
  {
    label: 'GPT Image 2.6 (gpt-image-2.6)',
    value: 'gpt-image-2.6',
    description: 'OpenAI-compatible text-to-image generation',
  },
  {
    label: 'Nano Banana 3 (nano-banana-3)',
    value: 'nano-banana-3',
    description: 'High-fidelity creative image generation',
  },
];

export const LIVE_SPEECH_MODELS: readonly LxmoneModelOption[] = [
  {
    label: 'Seed TTS 3.0 (seed-tts-3.0)',
    value: 'seed-tts-3.0',
    description: 'Natural text-to-speech synthesis',
  },
  {
    label: 'Seed Audio 1.5 (seed-audio-1.5)',
    value: 'seed-audio-1.5',
    description: 'Expressive audio and speech synthesis',
  },
];

export const VIDEO_ASPECT_RATIOS = [
  { label: '16:9 (Landscape)', value: '16:9' },
  { label: '9:16 (Portrait)', value: '9:16' },
  { label: '1:1 (Square)', value: '1:1' },
  { label: '4:3 (Standard)', value: '4:3' },
  { label: '3:4 (Vertical)', value: '3:4' },
  { label: '21:9 (Ultrawide)', value: '21:9' },
] as const;

export const VIDEO_RESOLUTIONS = [
  { label: '480p', value: '480p' },
  { label: '720p', value: '720p' },
  { label: '1080p', value: '1080p' },
  { label: '4K', value: '4K' },
] as const;

export const IMAGE_SIZES = [
  { label: '1024x1024 (1:1)', value: '1024x1024' },
  { label: '1536x1024 (3:2 Landscape)', value: '1536x1024' },
  { label: '1024x1536 (2:3 Portrait)', value: '1024x1536' },
  { label: '1792x1024 (16:9 Wide)', value: '1792x1024' },
  { label: '1024x1792 (9:16 Tall)', value: '1024x1792' },
] as const;

export const SPEECH_RESPONSE_FORMATS = [
  { label: 'MP3', value: 'mp3' },
  { label: 'WAV', value: 'wav' },
  { label: 'OPUS', value: 'opus' },
  { label: 'FLAC', value: 'flac' },
  { label: 'AAC', value: 'aac' },
  { label: 'PCM', value: 'pcm' },
] as const;
