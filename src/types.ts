import type { VideoStoryboard, VideoStyleSpec } from './lib/videoStoryboard.ts';

export type Language = 'bn' | 'en';

export type TabView = 'chat' | 'skills' | 'video' | 'schedules' | 'connectors' | 'gmail' | 'drive';

export type SkillCategory = 'video_style' | 'workflow' | 'writing' | 'automation' | 'custom';

export type SkillTriggerMode = 'always' | 'on_demand';

export interface SkillDefinition {
  id: string;
  name: string;
  slug?: string;
  category: SkillCategory;
  description: string;
  instructions: string;
  enabled: boolean;
  triggerMode: SkillTriggerMode;
  videoStyle?: VideoStyleSpec;
  sourceVideoName?: string;
  isBuiltIn?: boolean;
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConnectorState {
  gmail: boolean;
  drive: boolean;
  youtube: boolean;
  web: boolean;
  facebook: boolean;
  linkedin: boolean;
  telegram: boolean;
  remotion: boolean;
}

export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface CustomConnector {
  id: string;
  name: string;
  url: string;
  kind: 'mcp_server' | 'website_source' | 'webhook_action';
  description: string;
  enabled: boolean;
  apiKey?: string;
  mcpTools?: McpToolInfo[];
  serverName?: string;
}

export interface YoutubeProfile {
  channelId: string;
  title: string;
  customUrl?: string;
  thumbnailUrl?: string;
  subscriberCount?: string;
  videoCount?: string;
  grantedScopes: string[];
  hasUploadScope: boolean;
}

export interface FacebookProfile {
  id: string;
  name: string;
  pages: Array<{
    id: string;
    name: string;
    category?: string;
  }>;
  grantedPermissions?: string[];
  missingPermissions?: string[];
}

export interface LinkedinProfile {
  id: string;
  authorUrn: string;
  name: string;
  email?: string;
  pictureUrl?: string;
  grantedScopes?: string[];
  hasSocialScope?: boolean;
}

export interface TelegramChatSummary {
  id: string;
  title: string;
  username?: string;
  type: 'channel' | 'group' | 'supergroup' | 'saved';
  memberCount?: number;
  canPost?: boolean;
}

export interface TelegramProfile {
  mode: 'user' | 'bot';
  id: string;
  name: string;
  username?: string;
  phone?: string;
  chats: TelegramChatSummary[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface ToolExecutionStep {
  id: string;
  tool: string;
  connector:
    | 'gmail'
    | 'drive'
    | 'youtube'
    | 'web'
    | 'facebook'
    | 'linkedin'
    | 'telegram'
    | 'scheduler'
    | 'skills'
    | 'custom'
    | 'remotion'
    | 'voice';
  summary: string;
  status: 'completed' | 'pending_confirmation' | 'cancelled' | 'error';
}

export interface PendingGmailSendArgs {
  to: string;
  subject: string;
  body: string;
  attachDriveFileId?: string;
  attachDriveFileName?: string;
}

export interface PendingDriveCreateArgs {
  name: string;
  content: string;
  fileType: 'google_doc' | 'text' | 'markdown';
}

export interface PendingFacebookPostArgs {
  pageId: string;
  pageName: string;
  message: string;
  link?: string;
}

export interface PendingFacebookUploadArgs {
  pageId: string;
  pageName: string;
  title: string;
  description: string;
  source: 'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url';
  driveFileId?: string;
  driveFileName?: string;
  remoteVideoUrl?: string;
}

export interface PendingFacebookUpdatePageInfoArgs {
  pageId: string;
  pageName: string;
  about?: string;
  description?: string;
  website?: string;
  phone?: string;
  email?: string;
  singleLineAddress?: string;
}

export interface PendingFacebookUpdatePhotoArgs {
  pageId: string;
  pageName: string;
  photoType: 'profile' | 'cover';
  source: 'attached_image' | 'drive_image' | 'remote_url';
  driveFileId?: string;
  driveFileName?: string;
  remoteImageUrl?: string;
}

export interface PendingFacebookManagePostArgs {
  pageId: string;
  pageName: string;
  postId: string;
  operation: 'edit' | 'delete' | 'comment';
  message?: string;
}

export interface PendingCustomWebhookArgs {
  connectorId: string;
  connectorName: string;
  url: string;
  payloadSummary: string;
  payloadJson: string;
}

export interface PendingYoutubeUploadArgs {
  title: string;
  description: string;
  privacyStatus: 'private' | 'unlisted' | 'public';
  tags?: string[];
  source: 'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url';
  driveFileId?: string;
  driveFileName?: string;
  remoteVideoUrl?: string;
}

export interface PendingLinkedinPostArgs {
  commentary: string;
  link?: string;
  articleTitle?: string;
  visibility: 'PUBLIC' | 'CONNECTIONS';
}

export interface PendingLinkedinUploadArgs {
  title: string;
  commentary: string;
  visibility: 'PUBLIC' | 'CONNECTIONS';
  source: 'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url';
  driveFileId?: string;
  driveFileName?: string;
  remoteVideoUrl?: string;
}

export interface PendingTelegramPostArgs {
  targetChat: string;
  targetTitle?: string;
  text: string;
  replyToMessageId?: number;
}

export interface PendingTelegramUploadArgs {
  targetChat: string;
  targetTitle?: string;
  title: string;
  caption: string;
  source: 'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url';
  driveFileId?: string;
  driveFileName?: string;
  remoteVideoUrl?: string;
}

export interface PendingTelegramReactArgs {
  target: string;
  messageId?: number;
  emoji: string;
}

export interface PendingTelegramCommentArgs {
  target: string;
  messageId?: number;
  commentText: string;
}

export interface PendingTelegramForwardArgs {
  fromTarget: string;
  messageId?: number;
  toTarget: string;
}

export interface PendingTelegramManageArgs {
  targetChat: string;
  messageId: number;
  operation: 'pin' | 'unpin' | 'delete' | 'edit';
  newText?: string;
}

export type PendingAction =
  | {
      id: string;
      type: 'gmail_send_email';
      args: PendingGmailSendArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'drive_create_file';
      args: PendingDriveCreateArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'facebook_publish_post';
      args: PendingFacebookPostArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'facebook_upload_video';
      args: PendingFacebookUploadArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'facebook_update_page_info';
      args: PendingFacebookUpdatePageInfoArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'facebook_update_page_photo';
      args: PendingFacebookUpdatePhotoArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'facebook_manage_post';
      args: PendingFacebookManagePostArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'linkedin_publish_post';
      args: PendingLinkedinPostArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'linkedin_upload_video';
      args: PendingLinkedinUploadArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'telegram_publish_post';
      args: PendingTelegramPostArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'telegram_upload_video';
      args: PendingTelegramUploadArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'telegram_react_post';
      args: PendingTelegramReactArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'telegram_comment_post';
      args: PendingTelegramCommentArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'telegram_forward_post';
      args: PendingTelegramForwardArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'telegram_manage_message';
      args: PendingTelegramManageArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'custom_webhook_send';
      args: PendingCustomWebhookArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'youtube_upload_video';
      args: PendingYoutubeUploadArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'schedule_create_task';
      args: PendingScheduleCreateArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    }
  | {
      id: string;
      type: 'schedule_manage_task';
      args: PendingScheduleManageArgs;
      status: 'pending' | 'confirmed' | 'cancelled';
      resultMessage?: string;
    };

export type ScheduleFrequency = 'once' | 'daily' | 'weekly' | 'interval';

export type ScheduleExecutionMode =
  | 'ai_autonomous'
  | 'telegram_post'
  | 'facebook_post'
  | 'linkedin_post'
  | 'gmail_send'
  | 'webhook_trigger';

export interface ScheduleRunLog {
  id: string;
  startedAt: string;
  finishedAt: string;
  status: 'success' | 'error';
  summary: string;
  resultUrl?: string;
  error?: string;
  toolSteps?: Array<{
    tool: string;
    connector: string;
    summary: string;
    status: string;
  }>;
}

export interface ScheduledJob {
  id: string;
  title: string;
  taskPrompt: string;
  frequency: ScheduleFrequency;
  timeOfDay: string;
  runDate?: string;
  daysOfWeek?: number[];
  intervalMinutes?: number;
  timezoneOffsetMinutes: number;
  timezoneName: string;
  nextRunAt: string | null;
  status: 'active' | 'paused' | 'completed' | 'running' | 'failed';
  executionMode: ScheduleExecutionMode;
  directPayload?: Record<string, unknown>;
  language: Language;
  runCount: number;
  lastRunAt: string | null;
  lastStatus?: 'success' | 'error';
  lastSummary?: string;
  history: ScheduleRunLog[];
  createdAt: string;
  updatedAt: string;
}

export interface PendingScheduleCreateArgs {
  title: string;
  taskPrompt: string;
  frequency: ScheduleFrequency;
  timeOfDay: string;
  runDate?: string;
  daysOfWeek?: number[];
  intervalMinutes?: number;
  executionMode: ScheduleExecutionMode;
  directPayload?: Record<string, unknown>;
  timezoneOffsetMinutes?: number;
  timezoneName?: string;
}

export interface PendingScheduleManageArgs {
  jobId: string;
  jobTitle: string;
  operation: 'pause' | 'resume' | 'run_now' | 'delete';
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'audio' | 'document' | 'video';
  dataBase64: string;
  previewUrl?: string;
  durationSec?: number;
}

export interface ImportedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
}

export interface GeneratedAudioItem {
  id: string;
  title: string;
  script: string;
  voiceName: string;
  secondVoiceName?: string;
  mode: 'single' | 'dialogue';
  style?: string;
  mimeType: string;
  durationSec: number;
  audioBase64: string;
  model: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  attachments?: ChatAttachment[];
  toolSteps?: ToolExecutionStep[];
  pendingActions?: PendingAction[];
  sources?: GroundingSource[];
  generatedVideos?: VideoStoryboard[];
  generatedAudios?: GeneratedAudioItem[];
  importedDriveFiles?: ImportedDriveFile[];
  error?: string;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  isUnread: boolean;
}

export interface GmailMessageDetail extends GmailMessageSummary {
  body: string;
  attachments: Array<{
    filename: string;
    mimeType: string;
    size: number;
  }>;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
  ownerName?: string;
}

export interface DriveFilePreview {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
  content: string | null;
  isBinary: boolean;
}
