export type MusicProvider = "soundcloud" | "yandex" | "spotify" | "deezer" | "ytmusic" | "vk" | "local";

export interface ArtistRef {
  id?: string | null;
  name: string;
}

export interface Track {
  id: string;
  provider: MusicProvider;
  title: string;
  artist: string;
  album?: string | null;
  durationMs: number;
  cover?: string | null;
  streamRef: unknown;
  liked?: boolean;
  permalink?: string | null;
  artistId?: string | null;
  artists?: ArtistRef[];
  releaseDate?: string | null;
}

export interface PlaylistMeta {
  id: string;
  provider: MusicProvider;
  title: string;
  trackCount: number;
  cover?: string | null;
}

export interface PlaylistDetail {
  meta: PlaylistMeta;
  tracks: Track[];
}

export interface YandexStatus {
  login: string;
  uid: number;
  fullName?: string | null;
}

export interface YandexHome {
  status: YandexStatus;
  likedCount: number;
  playlists: PlaylistMeta[];
}

export interface HomeFeed {
  yandex: YandexHome | null;
  soundcloudChart: Track[] | null;
  soundcloudPlaylists?: PlaylistMeta[] | null;
  soundcloudStream?: Track[] | null;
  spotifyPlaylists?: PlaylistMeta[] | null;
  deezerChart?: Track[] | null;
  deezerPlaylists?: PlaylistMeta[] | null;
  vkAudio?: Track[] | null;
  vkPlaylists?: PlaylistMeta[] | null;
  ytmusicSections?: YtHomeSection[] | null;
}

export interface DeezerUser {
  id: number;
  name: string;
  picture?: string | null;
}

export interface VkUser {
  id: number;
  name: string;
  photo?: string | null;
}

export interface YtHomeSection {
  title: string;
  items: Track[];
  playlists: PlaylistMeta[];
}

export interface ArtistAlbum {
  id: string;
  title: string;
  year?: number | null;
  releaseDate?: string | null;
  cover?: string | null;
  trackCount?: number | null;
  genre?: string | null;
}

export interface ArtistProfile {
  id: string;
  provider: MusicProvider;
  name: string;
  cover?: string | null;
  description?: string | null;
  genres: string[];
  tracksCount?: number | null;
  topTracks: Track[];
  albums: ArtistAlbum[];
  allTracks?: Track[];
}

export interface SoundCloudUser {
  id: string;
  username: string;
  permalinkUrl?: string | null;
  avatarUrl?: string | null;
  /** True when connected via OAuth token (full access: private playlists + likes). */
  authed?: boolean;
}

export interface SpotifyUser {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  product?: string | null;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface Lyrics {
  synced: boolean;
  lines: LyricLine[];
  provider: string;
}

export type ZenLayout = "cover" | "lyrics" | "queue";

export type BgStyle = "default" | "glass" | "dynamic";
export type WeatherEffect = "none" | "rain" | "snow" | "leaves";
export type SidebarPosition = "left" | "right" | "top" | "bottom";
export type AnimationPreset = "smooth" | "fast" | "spring" | "none" | "custom";
export type AnimationEasing = "smooth" | "snappy" | "spring" | "linear";

export interface RobloxConfig {
  useAccentForText: boolean;
  islandPosition: "top" | "bottom" | "custom";
  islandX: number;
  islandY: number;
  lyricsMode: "world" | "island";
  lyricsFollowPlayer: boolean;
  lyricsFaceCamera: boolean;
  hotkeysEnabled: boolean;
  visibilityKey: string;
  previousKey: string;
  toggleKey: string;
  nextKey: string;
  glassBorderColor: string;
  glassBorderTransparency: number;
  islandScale: number;
  pillWidth: number;
  pillHeight: number;
  expandedWidth: number;
  expandedHeight: number;
  vinylSpinSpeed: number;
  lyricsDistance: number;
  sideOffset: number;
  heightOffset: number;
  letterFadeTime: number;
  letterBounce: number;

  backgroundColor: string;
  textColor: string;
  subtextColor: string;
  accentColor: string;
  lyricsColor: string;
  lyricsAccentColor: string;
  backgroundTransparency: number;
  lyricsEnabled: boolean;
}

export interface AppConfig {
  minecraft?: RobloxConfig;
  minecraftProfiles?: { id: string; name: string; settings: RobloxConfig }[];
  roblox?: RobloxConfig;
  robloxProfiles?: { id: string; name: string; settings: RobloxConfig }[];
  yandexToken: string | null;
  volume: number;
  muted: boolean;
  language: string;
  zenLayout: ZenLayout;
  zenBackgroundMode?: "inherit" | "custom";
  zenCustomBackground?: string | null;
  zenLyricsPosition?: "left" | "right" | "top" | "bottom";
  zenProgressiveLyrics?: boolean;
  playerBarPosition?: "bottom" | "top" | "left" | "right" | "floating";
  playerBarX?: number;
  playerBarY?: number;
  discordRpcEnabled: boolean;
  /** Track list rendering: "list" | "grid". */
  trackView: "list" | "grid";
  /** Where pinned items appear: "library" | "sidebar" | "both" | "none". */
  pinVisibility: "library" | "sidebar" | "both" | "none";
  soundcloudUser?: string | null;
  soundcloudToken?: string | null;
  customBackground?: string | null;
  backgroundOpacity?: number;
  backgroundBlur?: number;
  fadeEnabled?: boolean;
  visualizerEnabled?: boolean;
  visualizerStyle?: "bars" | "pulse" | "circle";
  visualizerPosition?: "bottom" | "top" | "left" | "right" | "edges";
  visualizerSize?: number;
  visualizerColor?: string;
  visualizerNeon?: boolean;
  accentColor?: string;
  waveColor?: string;
  waveCustomColors?: [string, string];
  visualizerInZen?: boolean;
  zenBlur?: number;
  waveSkipLiked?: boolean;
  pinGroupByService?: boolean;
  soundcloudChartsEnabled?: boolean;
  soundcloudStreamEnabled?: boolean;
  discordRpcTranslate?: boolean;
  discordRpcLocalCovers?: boolean;
  miniPlayerRepeat?: boolean;
  lastDownloadCommit?: string | null;
  closeToTray?: boolean;
  waveAutoplay?: boolean;
  trackNotifications?: boolean;
  spotifyClientId?: string | null;
  spotifyClientSecret?: string | null;
  spotifyToken?: string | null;
  deezerArl?: string | null;
  deezerUser?: DeezerUser | null;
  vkUserId?: number | null;
  vkUser?: VkUser | null;
  ytmusicCookie?: string | null;
  yoxiumToken?: string | null;
  yoxiumUser?: YoxiumAccount | null;
  equalizerEnabled?: boolean;
  equalizerPreset?: string;
  equalizerBands?: number[];
  equalizerChannelMode?: "both" | "left" | "right";
  spatialAudioEnabled?: boolean;
  spatialAudioWidth?: number;
  spatialAudioBass?: number;
  bgStyle?: BgStyle;
  appTheme?: string;
  customAppTheme?: CustomAppTheme;
  glassOpacity?: number;
  glassBlur?: number;
  glassBlurScene?: boolean;
  dynamicBlur?: number;
  dynamicOpacity?: number;
  weatherEffect?: WeatherEffect;
  weatherIntensity?: number;
  weatherProfiles?: Partial<Record<"rain" | "snow" | "leaves", { color?: string; size?: number; width?: number; speed?: number }>>;
  pinsCollapsible?: boolean;
  likedDefaultProvider?: "auto" | "yandex" | "soundcloud" | "spotify" | "deezer" | "ytmusic" | "vk" | "local";
  zenLyricsFontSize?: number;
  pinsCollapsed?: boolean;
  pinnedTracksCollapsed?: boolean;
  pinnedPlaylistsCollapsed?: boolean;
  likedNavCollapsed?: boolean;
  playlistsNavCollapsed?: boolean;
  pinnedServiceCollapsed?: Record<string, boolean>;
  homeSections?: string[];
  homeWidgets?: import("./homeWidgets").HomeWidget[];
  waveModes?: string[];
  sidebarPosition?: SidebarPosition;
  sidebarCollapsed?: boolean;
  animationPreset?: AnimationPreset;
  customAnimationDuration?: number;
  customAnimationEasing?: AnimationEasing;
  customFontFamily?: string | null;
  customFontSource?: "default" | "google" | "local" | "custom";
  customFontUrl?: string | null;
  fontSizeScale?: number;
  downloadDir?: string | null;
  yandexDirect?: boolean;
  proxyUrl?: string | null;
  serviceProxies?: Partial<Record<"yandex" | "soundcloud" | "spotify" | "deezer" | "ytmusic" | "vk", string>>;
}

export interface CustomAppTheme {
  bg: string;
  surfaces: [string, string, string, string];
  line: string;
  accent: string;
}

export interface YoxiumAccount {
  hasPremium: boolean;
  premiumSource?: string | null;
  discordId: string;
  username: string;
  displayName: string;
  avatar: string;
  roles: string[];
}

export interface Album {
  id: string;
  name: string;
  cover?: string | null;
  tracks: Track[];
  localVersion?: number;
  publication?: {id:string;url:string;ownerId:string;revision:number;syncEnabled:boolean;dirty:boolean}|null;
  subscription?: {id:string;revision:number;enabled:boolean;syncActive:boolean;author:ShareAuthor;missing?:boolean}|null;
}

export interface ShareAuthor {id:string;name:string;avatar?:string|null;profileUrl:string}
export interface SharedPreview extends PlaylistDetail {shared:{id:string;kind:'liked'|'album';revision:number;syncEnabled:boolean;author?:ShareAuthor|null}}

export interface RotorBatch {
  sessionId: string;
  batchId: string;
  tracks: Track[];
}
