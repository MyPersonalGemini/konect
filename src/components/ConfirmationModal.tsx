import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  FilePlus2,
  Forward,
  Heart,
  Linkedin,
  Mail,
  MessageSquare,
  Paperclip,
  Pin,
  Send,
  Share2,
  Webhook,
  X,
  Youtube,
} from 'lucide-react';
import type {
  Language,
  PendingAction,
  PendingCustomWebhookArgs,
  PendingDriveCreateArgs,
  PendingFacebookManagePostArgs,
  PendingFacebookPostArgs,
  PendingFacebookUpdatePageInfoArgs,
  PendingFacebookUpdatePhotoArgs,
  PendingFacebookUploadArgs,
  PendingGmailSendArgs,
  PendingLinkedinPostArgs,
  PendingLinkedinUploadArgs,
  PendingScheduleCreateArgs,
  PendingScheduleManageArgs,
  PendingTelegramCommentArgs,
  PendingTelegramForwardArgs,
  PendingTelegramManageArgs,
  PendingTelegramPostArgs,
  PendingTelegramReactArgs,
  PendingTelegramUploadArgs,
  PendingYoutubeUploadArgs,
  ScheduleExecutionMode,
  ScheduleFrequency,
  TelegramChatSummary,
} from '../types.ts';
import { getCopy } from '../lib/i18n.ts';

type EditedActionArgs =
  | PendingGmailSendArgs
  | PendingDriveCreateArgs
  | PendingFacebookPostArgs
  | PendingFacebookUploadArgs
  | PendingFacebookUpdatePageInfoArgs
  | PendingFacebookUpdatePhotoArgs
  | PendingFacebookManagePostArgs
  | PendingLinkedinPostArgs
  | PendingLinkedinUploadArgs
  | PendingTelegramPostArgs
  | PendingTelegramUploadArgs
  | PendingTelegramReactArgs
  | PendingTelegramCommentArgs
  | PendingTelegramForwardArgs
  | PendingTelegramManageArgs
  | PendingCustomWebhookArgs
  | PendingYoutubeUploadArgs
  | PendingScheduleCreateArgs
  | PendingScheduleManageArgs;

interface ConfirmationModalProps {
  action: PendingAction | null;
  language: Language;
  isExecuting: boolean;
  error: string | null;
  facebookPages?: Array<{ id: string; name: string; category?: string }>;
  facebookMissingPermissions?: string[];
  telegramChats?: TelegramChatSummary[];
  onConfirm: (actionId: string, editedArgs: EditedActionArgs) => void;
  onCancel: (actionId: string) => void;
  onClose: () => void;
}

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '🎉', '👏', '🤩'];

export const ConfirmationModal: React.FC<ConfirmationModalProps> = ({
  action,
  language,
  isExecuting,
  error,
  facebookPages = [],
  facebookMissingPermissions = [],
  telegramChats = [],
  onConfirm,
  onCancel,
  onClose,
}) => {
  const t = getCopy(language).confirmModal;

  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachDriveFileId, setAttachDriveFileId] = useState<string | undefined>(undefined);
  const [attachDriveFileName, setAttachDriveFileName] = useState<string | undefined>(undefined);

  const [fileName, setFileName] = useState('');
  const [fileContent, setFileContent] = useState('');
  const [fileType, setFileType] = useState<'google_doc' | 'text' | 'markdown'>('google_doc');

  const [fbPageId, setFbPageId] = useState('');
  const [fbPageName, setFbPageName] = useState('');
  const [fbMessage, setFbMessage] = useState('');
  const [fbLink, setFbLink] = useState('');

  const [fbVidPageId, setFbVidPageId] = useState('');
  const [fbVidPageName, setFbVidPageName] = useState('');
  const [fbVidTitle, setFbVidTitle] = useState('');
  const [fbVidDesc, setFbVidDesc] = useState('');
  const [fbVidSource, setFbVidSource] = useState<
    'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url'
  >('current_storyboard');
  const [fbVidDriveFileId, setFbVidDriveFileId] = useState<string | undefined>(undefined);
  const [fbVidDriveFileName, setFbVidDriveFileName] = useState<string | undefined>(undefined);
  const [fbVidRemoteUrl, setFbVidRemoteUrl] = useState<string | undefined>(undefined);

  const [fbInfoPageId, setFbInfoPageId] = useState('');
  const [fbInfoPageName, setFbInfoPageName] = useState('');
  const [fbInfoAbout, setFbInfoAbout] = useState('');
  const [fbInfoDesc, setFbInfoDesc] = useState('');
  const [fbInfoWebsite, setFbInfoWebsite] = useState('');
  const [fbInfoPhone, setFbInfoPhone] = useState('');
  const [fbInfoEmail, setFbInfoEmail] = useState('');
  const [fbInfoAddress, setFbInfoAddress] = useState('');

  const [fbPhotoPageId, setFbPhotoPageId] = useState('');
  const [fbPhotoPageName, setFbPhotoPageName] = useState('');
  const [fbPhotoType, setFbPhotoType] = useState<'profile' | 'cover'>('profile');
  const [fbPhotoSource, setFbPhotoSource] = useState<'attached_image' | 'drive_image' | 'remote_url'>(
    'attached_image'
  );
  const [fbPhotoDriveId, setFbPhotoDriveId] = useState<string | undefined>(undefined);
  const [fbPhotoDriveName, setFbPhotoDriveName] = useState<string | undefined>(undefined);
  const [fbPhotoRemoteUrl, setFbPhotoRemoteUrl] = useState('');

  const [fbPostOpPageId, setFbPostOpPageId] = useState('');
  const [fbPostOpPageName, setFbPostOpPageName] = useState('');
  const [fbPostOpId, setFbPostOpId] = useState('');
  const [fbPostOpType, setFbPostOpType] = useState<'edit' | 'delete' | 'comment'>('edit');
  const [fbPostOpMsg, setFbPostOpMsg] = useState('');

  const [whConnectorId, setWhConnectorId] = useState('');
  const [whConnectorName, setWhConnectorName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whSummary, setWhSummary] = useState('');
  const [whPayloadJson, setWhPayloadJson] = useState('');

  const [ytTitle, setYtTitle] = useState('');
  const [ytDesc, setYtDesc] = useState('');
  const [ytPrivacy, setYtPrivacy] = useState<'private' | 'unlisted' | 'public'>('private');
  const [ytTagsText, setYtTagsText] = useState('');
  const [ytSource, setYtSource] = useState<
    'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url'
  >('current_storyboard');
  const [ytDriveFileId, setYtDriveFileId] = useState<string | undefined>(undefined);
  const [ytDriveFileName, setYtDriveFileName] = useState<string | undefined>(undefined);
  const [ytRemoteUrl, setYtRemoteUrl] = useState<string | undefined>(undefined);

  const [liCommentary, setLiCommentary] = useState('');
  const [liLink, setLiLink] = useState('');
  const [liArticleTitle, setLiArticleTitle] = useState('');
  const [liVisibility, setLiVisibility] = useState<'PUBLIC' | 'CONNECTIONS'>('PUBLIC');

  const [liVidTitle, setLiVidTitle] = useState('');
  const [liVidCommentary, setLiVidCommentary] = useState('');
  const [liVidVisibility, setLiVidVisibility] = useState<'PUBLIC' | 'CONNECTIONS'>('PUBLIC');
  const [liVidSource, setLiVidSource] = useState<
    'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url'
  >('current_storyboard');
  const [liVidDriveFileId, setLiVidDriveFileId] = useState<string | undefined>(undefined);
  const [liVidDriveFileName, setLiVidDriveFileName] = useState<string | undefined>(undefined);
  const [liVidRemoteUrl, setLiVidRemoteUrl] = useState<string | undefined>(undefined);

  const [tgTargetChat, setTgTargetChat] = useState('');
  const [tgTargetTitle, setTgTargetTitle] = useState('');
  const [tgPostText, setTgPostText] = useState('');
  const [tgReplyToId, setTgReplyToId] = useState<number | undefined>(undefined);

  const [tgVidTargetChat, setTgVidTargetChat] = useState('');
  const [tgVidTargetTitle, setTgVidTargetTitle] = useState('');
  const [tgVidTitle, setTgVidTitle] = useState('');
  const [tgVidCaption, setTgVidCaption] = useState('');
  const [tgVidSource, setTgVidSource] = useState<
    'current_storyboard' | 'attached_video' | 'drive_video' | 'remote_url'
  >('current_storyboard');
  const [tgVidDriveFileId, setTgVidDriveFileId] = useState<string | undefined>(undefined);
  const [tgVidDriveFileName, setTgVidDriveFileName] = useState<string | undefined>(undefined);
  const [tgVidRemoteUrl, setTgVidRemoteUrl] = useState<string | undefined>(undefined);

  const [tgReactTarget, setTgReactTarget] = useState('');
  const [tgReactMsgId, setTgReactMsgId] = useState('');
  const [tgReactEmoji, setTgReactEmoji] = useState('👍');

  const [tgCommentTarget, setTgCommentTarget] = useState('');
  const [tgCommentMsgId, setTgCommentMsgId] = useState('');
  const [tgCommentText, setTgCommentText] = useState('');

  const [tgFwdFromTarget, setTgFwdFromTarget] = useState('');
  const [tgFwdMsgId, setTgFwdMsgId] = useState('');
  const [tgFwdToTarget, setTgFwdToTarget] = useState('me');

  const [tgManageTargetChat, setTgManageTargetChat] = useState('');
  const [tgManageMsgId, setTgManageMsgId] = useState('');
  const [tgManageOp, setTgManageOp] = useState<'pin' | 'unpin' | 'delete' | 'edit'>('pin');
  const [tgManageNewText, setTgManageNewText] = useState('');

  const [schedTitle, setSchedTitle] = useState('');
  const [schedPrompt, setSchedPrompt] = useState('');
  const [schedFrequency, setSchedFrequency] = useState<ScheduleFrequency>('once');
  const [schedTime, setSchedTime] = useState('23:00');
  const [schedDate, setSchedDate] = useState('');
  const [schedInterval, setSchedInterval] = useState('60');
  const [schedMode, setSchedMode] = useState<ScheduleExecutionMode>('ai_autonomous');
  const [schedDaysOfWeek, setSchedDaysOfWeek] = useState<number[] | undefined>(undefined);
  const [schedTzOffset, setSchedTzOffset] = useState<number | undefined>(undefined);
  const [schedTzName, setSchedTzName] = useState<string | undefined>(undefined);

  const [schedManageJobId, setSchedManageJobId] = useState('');
  const [schedManageTitle, setSchedManageTitle] = useState('');
  const [schedManageOp, setSchedManageOp] = useState<'pause' | 'resume' | 'run_now' | 'delete'>('pause');

  useEffect(() => {
    if (!action) return;
    if (action.type === 'gmail_send_email') {
      setTo(action.args.to);
      setSubject(action.args.subject);
      setBody(action.args.body);
      setAttachDriveFileId(action.args.attachDriveFileId);
      setAttachDriveFileName(action.args.attachDriveFileName);
    } else if (action.type === 'drive_create_file') {
      setFileName(action.args.name);
      setFileContent(action.args.content);
      setFileType(action.args.fileType);
    } else if (action.type === 'facebook_publish_post') {
      const matched = facebookPages.find((p) => p.id === action.args.pageId) || facebookPages[0];
      setFbPageId(matched?.id || action.args.pageId);
      setFbPageName(matched?.name || action.args.pageName);
      setFbMessage(action.args.message);
      setFbLink(action.args.link || '');
    } else if (action.type === 'facebook_upload_video') {
      const matched = facebookPages.find((p) => p.id === action.args.pageId) || facebookPages[0];
      setFbVidPageId(matched?.id || action.args.pageId);
      setFbVidPageName(matched?.name || action.args.pageName);
      setFbVidTitle(action.args.title);
      setFbVidDesc(action.args.description);
      setFbVidSource(action.args.source);
      setFbVidDriveFileId(action.args.driveFileId);
      setFbVidDriveFileName(action.args.driveFileName);
      setFbVidRemoteUrl(action.args.remoteVideoUrl);
    } else if (action.type === 'facebook_update_page_info') {
      const matched = facebookPages.find((p) => p.id === action.args.pageId) || facebookPages[0];
      setFbInfoPageId(matched?.id || action.args.pageId);
      setFbInfoPageName(matched?.name || action.args.pageName);
      setFbInfoAbout(action.args.about || '');
      setFbInfoDesc(action.args.description || '');
      setFbInfoWebsite(action.args.website || '');
      setFbInfoPhone(action.args.phone || '');
      setFbInfoEmail(action.args.email || '');
      setFbInfoAddress(action.args.singleLineAddress || '');
    } else if (action.type === 'facebook_update_page_photo') {
      const matched = facebookPages.find((p) => p.id === action.args.pageId) || facebookPages[0];
      setFbPhotoPageId(matched?.id || action.args.pageId);
      setFbPhotoPageName(matched?.name || action.args.pageName);
      setFbPhotoType(action.args.photoType);
      setFbPhotoSource(action.args.source);
      setFbPhotoDriveId(action.args.driveFileId);
      setFbPhotoDriveName(action.args.driveFileName);
      setFbPhotoRemoteUrl(action.args.remoteImageUrl || '');
    } else if (action.type === 'facebook_manage_post') {
      const matched = facebookPages.find((p) => p.id === action.args.pageId) || facebookPages[0];
      setFbPostOpPageId(matched?.id || action.args.pageId);
      setFbPostOpPageName(matched?.name || action.args.pageName);
      setFbPostOpId(action.args.postId);
      setFbPostOpType(action.args.operation);
      setFbPostOpMsg(action.args.message || '');
    } else if (action.type === 'linkedin_publish_post') {
      setLiCommentary(action.args.commentary);
      setLiLink(action.args.link || '');
      setLiArticleTitle(action.args.articleTitle || '');
      setLiVisibility(action.args.visibility || 'PUBLIC');
    } else if (action.type === 'linkedin_upload_video') {
      setLiVidTitle(action.args.title);
      setLiVidCommentary(action.args.commentary);
      setLiVidVisibility(action.args.visibility || 'PUBLIC');
      setLiVidSource(action.args.source);
      setLiVidDriveFileId(action.args.driveFileId);
      setLiVidDriveFileName(action.args.driveFileName);
      setLiVidRemoteUrl(action.args.remoteVideoUrl);
    } else if (action.type === 'telegram_publish_post') {
      setTgTargetChat(action.args.targetChat || telegramChats[0]?.id || 'me');
      setTgTargetTitle(action.args.targetTitle || '');
      setTgPostText(action.args.text || '');
      setTgReplyToId(action.args.replyToMessageId);
    } else if (action.type === 'telegram_upload_video') {
      setTgVidTargetChat(action.args.targetChat || telegramChats[0]?.id || 'me');
      setTgVidTargetTitle(action.args.targetTitle || '');
      setTgVidTitle(action.args.title || 'Konekt AI Video');
      setTgVidCaption(action.args.caption || '');
      setTgVidSource(action.args.source);
      setTgVidDriveFileId(action.args.driveFileId);
      setTgVidDriveFileName(action.args.driveFileName);
      setTgVidRemoteUrl(action.args.remoteVideoUrl);
    } else if (action.type === 'telegram_react_post') {
      setTgReactTarget(action.args.target || '');
      setTgReactMsgId(action.args.messageId ? String(action.args.messageId) : '');
      setTgReactEmoji(action.args.emoji || '👍');
    } else if (action.type === 'telegram_comment_post') {
      setTgCommentTarget(action.args.target || '');
      setTgCommentMsgId(action.args.messageId ? String(action.args.messageId) : '');
      setTgCommentText(action.args.commentText || '');
    } else if (action.type === 'telegram_forward_post') {
      setTgFwdFromTarget(action.args.fromTarget || '');
      setTgFwdMsgId(action.args.messageId ? String(action.args.messageId) : '');
      setTgFwdToTarget(action.args.toTarget || telegramChats[0]?.id || 'me');
    } else if (action.type === 'telegram_manage_message') {
      setTgManageTargetChat(action.args.targetChat || telegramChats[0]?.id || '');
      setTgManageMsgId(action.args.messageId ? String(action.args.messageId) : '');
      setTgManageOp(action.args.operation || 'pin');
      setTgManageNewText(action.args.newText || '');
    } else if (action.type === 'youtube_upload_video') {
      setYtTitle(action.args.title);
      setYtDesc(action.args.description);
      setYtPrivacy(action.args.privacyStatus);
      setYtTagsText((action.args.tags || []).join(', '));
      setYtSource(action.args.source);
      setYtDriveFileId(action.args.driveFileId);
      setYtDriveFileName(action.args.driveFileName);
      setYtRemoteUrl(action.args.remoteVideoUrl);
    } else if (action.type === 'schedule_create_task') {
      setSchedTitle(action.args.title || '');
      setSchedPrompt(action.args.taskPrompt || '');
      setSchedFrequency(action.args.frequency || 'once');
      setSchedTime(action.args.timeOfDay || '23:00');
      setSchedDate(action.args.runDate || '');
      setSchedInterval(action.args.intervalMinutes ? String(action.args.intervalMinutes) : '60');
      setSchedMode(action.args.executionMode || 'ai_autonomous');
      setSchedDaysOfWeek(action.args.daysOfWeek);
      setSchedTzOffset(action.args.timezoneOffsetMinutes);
      setSchedTzName(action.args.timezoneName);
    } else if (action.type === 'schedule_manage_task') {
      setSchedManageJobId(action.args.jobId || '');
      setSchedManageTitle(action.args.jobTitle || '');
      setSchedManageOp(action.args.operation || 'pause');
    } else {
      setWhConnectorId(action.args.connectorId);
      setWhConnectorName(action.args.connectorName);
      setWhUrl(action.args.url);
      setWhSummary(action.args.payloadSummary);
      setWhPayloadJson(action.args.payloadJson);
    }
  }, [action, telegramChats]);

  if (!action) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (action.type === 'gmail_send_email') {
      onConfirm(action.id, {
        to: to.trim(),
        subject: subject.trim(),
        body,
        attachDriveFileId,
        attachDriveFileName,
      });
    } else if (action.type === 'drive_create_file') {
      onConfirm(action.id, {
        name: fileName.trim(),
        content: fileContent,
        fileType,
      });
    } else if (action.type === 'facebook_publish_post') {
      onConfirm(action.id, {
        pageId: fbPageId,
        pageName: fbPageName,
        message: fbMessage,
        link: fbLink.trim() || undefined,
      });
    } else if (action.type === 'facebook_upload_video') {
      onConfirm(action.id, {
        pageId: fbVidPageId,
        pageName: fbVidPageName,
        title: fbVidTitle.trim() || 'Konekt AI Video',
        description: fbVidDesc,
        source: fbVidSource,
        driveFileId: fbVidDriveFileId,
        driveFileName: fbVidDriveFileName,
        remoteVideoUrl: fbVidRemoteUrl,
      });
    } else if (action.type === 'facebook_update_page_info') {
      onConfirm(action.id, {
        pageId: fbInfoPageId,
        pageName: fbInfoPageName,
        about: fbInfoAbout.trim() ? fbInfoAbout : action.args.about !== undefined ? '' : undefined,
        description:
          fbInfoDesc.trim() ? fbInfoDesc : action.args.description !== undefined ? '' : undefined,
        website: fbInfoWebsite.trim() ? fbInfoWebsite.trim() : action.args.website !== undefined ? '' : undefined,
        phone: fbInfoPhone.trim() ? fbInfoPhone.trim() : action.args.phone !== undefined ? '' : undefined,
        email: fbInfoEmail.trim() ? fbInfoEmail.trim() : action.args.email !== undefined ? '' : undefined,
        singleLineAddress:
          fbInfoAddress.trim()
            ? fbInfoAddress.trim()
            : action.args.singleLineAddress !== undefined
            ? ''
            : undefined,
      });
    } else if (action.type === 'facebook_update_page_photo') {
      onConfirm(action.id, {
        pageId: fbPhotoPageId,
        pageName: fbPhotoPageName,
        photoType: fbPhotoType,
        source: fbPhotoSource,
        driveFileId: fbPhotoDriveId,
        driveFileName: fbPhotoDriveName,
        remoteImageUrl: fbPhotoRemoteUrl.trim() || undefined,
      });
    } else if (action.type === 'facebook_manage_post') {
      onConfirm(action.id, {
        pageId: fbPostOpPageId,
        pageName: fbPostOpPageName,
        postId: fbPostOpId.trim(),
        operation: fbPostOpType,
        message: fbPostOpType === 'delete' ? undefined : fbPostOpMsg,
      });
    } else if (action.type === 'linkedin_publish_post') {
      onConfirm(action.id, {
        commentary: liCommentary,
        link: liLink.trim() || undefined,
        articleTitle: liArticleTitle.trim() || undefined,
        visibility: liVisibility,
      });
    } else if (action.type === 'linkedin_upload_video') {
      onConfirm(action.id, {
        title: liVidTitle.trim() || 'Konekt AI Video',
        commentary: liVidCommentary,
        visibility: liVidVisibility,
        source: liVidSource,
        driveFileId: liVidDriveFileId,
        driveFileName: liVidDriveFileName,
        remoteVideoUrl: liVidRemoteUrl,
      });
    } else if (action.type === 'telegram_publish_post') {
      onConfirm(action.id, {
        targetChat: tgTargetChat.trim() || 'me',
        targetTitle: tgTargetTitle.trim() || undefined,
        text: tgPostText,
        replyToMessageId: tgReplyToId,
      });
    } else if (action.type === 'telegram_upload_video') {
      onConfirm(action.id, {
        targetChat: tgVidTargetChat.trim() || 'me',
        targetTitle: tgVidTargetTitle.trim() || undefined,
        title: tgVidTitle.trim() || 'Konekt AI Video',
        caption: tgVidCaption,
        source: tgVidSource,
        driveFileId: tgVidDriveFileId,
        driveFileName: tgVidDriveFileName,
        remoteVideoUrl: tgVidRemoteUrl,
      });
    } else if (action.type === 'telegram_react_post') {
      const parsedId = tgReactMsgId.trim() ? Number(tgReactMsgId.trim()) : undefined;
      onConfirm(action.id, {
        target: tgReactTarget.trim(),
        messageId: parsedId && Number.isFinite(parsedId) ? parsedId : undefined,
        emoji: tgReactEmoji.trim() || '👍',
      });
    } else if (action.type === 'telegram_comment_post') {
      const parsedId = tgCommentMsgId.trim() ? Number(tgCommentMsgId.trim()) : undefined;
      onConfirm(action.id, {
        target: tgCommentTarget.trim(),
        messageId: parsedId && Number.isFinite(parsedId) ? parsedId : undefined,
        commentText: tgCommentText,
      });
    } else if (action.type === 'telegram_forward_post') {
      const parsedId = tgFwdMsgId.trim() ? Number(tgFwdMsgId.trim()) : undefined;
      onConfirm(action.id, {
        fromTarget: tgFwdFromTarget.trim(),
        messageId: parsedId && Number.isFinite(parsedId) ? parsedId : undefined,
        toTarget: tgFwdToTarget.trim() || 'me',
      });
    } else if (action.type === 'telegram_manage_message') {
      onConfirm(action.id, {
        targetChat: tgManageTargetChat.trim(),
        messageId: Number(tgManageMsgId.trim() || 0),
        operation: tgManageOp,
        newText: tgManageOp === 'edit' ? tgManageNewText : undefined,
      });
    } else if (action.type === 'youtube_upload_video') {
      onConfirm(action.id, {
        title: ytTitle.trim() || 'Konekt AI Video',
        description: ytDesc,
        privacyStatus: ytPrivacy,
        tags: ytTagsText
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        source: ytSource,
        driveFileId: ytDriveFileId,
        driveFileName: ytDriveFileName,
        remoteVideoUrl: ytRemoteUrl,
      });
    } else if (action.type === 'schedule_create_task') {
      onConfirm(action.id, {
        title: schedTitle.trim() || 'Scheduled Automation',
        taskPrompt: schedPrompt.trim(),
        frequency: schedFrequency,
        timeOfDay: schedTime || '23:00',
        runDate: schedFrequency === 'once' ? schedDate || undefined : undefined,
        daysOfWeek: schedFrequency === 'weekly' ? schedDaysOfWeek : undefined,
        intervalMinutes:
          schedFrequency === 'interval'
            ? Math.max(1, Number.parseInt(schedInterval || '60', 10))
            : undefined,
        executionMode: schedMode,
        timezoneOffsetMinutes: schedTzOffset,
        timezoneName: schedTzName,
      });
    } else if (action.type === 'schedule_manage_task') {
      onConfirm(action.id, {
        jobId: schedManageJobId,
        jobTitle: schedManageTitle,
        operation: schedManageOp,
      });
    } else {
      onConfirm(action.id, {
        connectorId: whConnectorId,
        connectorName: whConnectorName,
        url: whUrl,
        payloadSummary: whSummary,
        payloadJson: whPayloadJson,
      });
    }
  };

  const title =
    action.type === 'gmail_send_email'
      ? t.emailTitle
      : action.type === 'drive_create_file'
      ? t.driveTitle
      : action.type === 'facebook_publish_post'
      ? t.facebookTitle
      : action.type === 'facebook_upload_video'
      ? t.fbVideoTitle
      : action.type === 'facebook_update_page_info'
      ? t.fbPageInfoTitle
      : action.type === 'facebook_update_page_photo'
      ? t.fbPhotoTitle
      : action.type === 'facebook_manage_post'
      ? t.fbManagePostTitle
      : action.type === 'linkedin_publish_post'
      ? t.liPostTitle
      : action.type === 'linkedin_upload_video'
      ? t.liVideoTitle
      : action.type === 'telegram_publish_post'
      ? t.tgPostTitle
      : action.type === 'telegram_upload_video'
      ? t.tgVideoTitle
      : action.type === 'telegram_react_post'
      ? t.tgReactTitle
      : action.type === 'telegram_comment_post'
      ? t.tgCommentTitle
      : action.type === 'telegram_forward_post'
      ? t.tgForwardTitle
      : action.type === 'telegram_manage_message'
      ? t.tgManageTitle
      : action.type === 'youtube_upload_video'
      ? t.youtubeTitle
      : action.type === 'schedule_create_task'
      ? t.schedCreateTitle
      : action.type === 'schedule_manage_task'
      ? t.schedManageTitle
      : t.webhookTitle;

  const warning =
    action.type === 'gmail_send_email'
      ? t.emailWarning
      : action.type === 'drive_create_file'
      ? t.driveWarning
      : action.type === 'facebook_publish_post'
      ? t.facebookWarning
      : action.type === 'facebook_upload_video'
      ? t.fbVideoWarning
      : action.type === 'facebook_update_page_info'
      ? t.fbPageInfoWarning
      : action.type === 'facebook_update_page_photo'
      ? t.fbPhotoWarning
      : action.type === 'facebook_manage_post'
      ? t.fbManagePostWarning
      : action.type === 'linkedin_publish_post'
      ? t.liPostWarning
      : action.type === 'linkedin_upload_video'
      ? t.liVideoWarning
      : action.type === 'telegram_publish_post'
      ? t.tgPostWarning
      : action.type === 'telegram_upload_video'
      ? t.tgVideoWarning
      : action.type === 'telegram_react_post'
      ? t.tgReactWarning
      : action.type === 'telegram_comment_post'
      ? t.tgCommentWarning
      : action.type === 'telegram_forward_post'
      ? t.tgForwardWarning
      : action.type === 'telegram_manage_message'
      ? t.tgManageWarning
      : action.type === 'youtube_upload_video'
      ? t.youtubeWarning
      : action.type === 'schedule_create_task'
      ? t.schedCreateWarning
      : action.type === 'schedule_manage_task'
      ? t.schedManageWarning
      : t.webhookWarning;

  const confirmLabel =
    action.type === 'gmail_send_email'
      ? t.confirmSend
      : action.type === 'drive_create_file'
      ? t.confirmSave
      : action.type === 'facebook_publish_post'
      ? t.confirmFacebook
      : action.type === 'facebook_upload_video'
      ? t.confirmFbVideoUpload
      : action.type === 'facebook_update_page_info'
      ? t.confirmFbPageInfo
      : action.type === 'facebook_update_page_photo'
      ? t.confirmFbPhoto
      : action.type === 'facebook_manage_post'
      ? t.confirmFbManagePost
      : action.type === 'linkedin_publish_post'
      ? t.confirmLinkedin
      : action.type === 'linkedin_upload_video'
      ? t.confirmLiVideoUpload
      : action.type === 'telegram_publish_post'
      ? t.confirmTgPost
      : action.type === 'telegram_upload_video'
      ? t.confirmTgVideoUpload
      : action.type === 'telegram_react_post'
      ? t.confirmTgReact
      : action.type === 'telegram_comment_post'
      ? t.confirmTgComment
      : action.type === 'telegram_forward_post'
      ? t.confirmTgForward
      : action.type === 'telegram_manage_message'
      ? t.confirmTgManage
      : action.type === 'youtube_upload_video'
      ? t.confirmYoutubeUpload
      : action.type === 'schedule_create_task'
      ? t.schedConfirmCreate
      : action.type === 'schedule_manage_task'
      ? t.schedConfirmManage
      : t.confirmWebhook;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full sm:max-w-xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3 shrink-0" />

        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              {action.type === 'gmail_send_email' ? (
                <Mail className="w-5 h-5" />
              ) : action.type === 'drive_create_file' ? (
                <FilePlus2 className="w-5 h-5" />
              ) : action.type === 'facebook_publish_post' ||
                action.type === 'facebook_upload_video' ||
                action.type === 'facebook_update_page_info' ||
                action.type === 'facebook_update_page_photo' ||
                action.type === 'facebook_manage_post' ? (
                <Share2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              ) : action.type === 'linkedin_publish_post' ||
                action.type === 'linkedin_upload_video' ? (
                <Linkedin className="w-5 h-5 text-sky-700 dark:text-sky-400" />
              ) : action.type === 'telegram_react_post' ? (
                <Heart className="w-5 h-5 text-rose-500" />
              ) : action.type === 'telegram_comment_post' ? (
                <MessageSquare className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              ) : action.type === 'telegram_forward_post' ? (
                <Forward className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              ) : action.type === 'telegram_manage_message' ? (
                <Pin className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              ) : action.type === 'telegram_publish_post' ||
                action.type === 'telegram_upload_video' ? (
                <Send className="w-5 h-5 text-sky-600 dark:text-sky-400" />
              ) : action.type === 'youtube_upload_video' ? (
                <Youtube className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              ) : action.type === 'schedule_create_task' ||
                action.type === 'schedule_manage_task' ? (
                <CalendarClock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              ) : (
                <Webhook className="w-5 h-5" />
              )}
            </div>
            <h2
              id="confirm-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExecuting}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-y-auto">
          <div className="p-5 space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{warning}</p>

            {action.type.startsWith('facebook_') &&
              (() => {
                const needed =
                  action.type === 'facebook_update_page_info' ||
                  action.type === 'facebook_update_page_photo'
                    ? ['pages_manage_metadata']
                    : ['pages_manage_posts', 'pages_read_engagement'];
                const lacking = needed.filter((p) => facebookMissingPermissions.includes(p));
                if (lacking.length === 0) return null;
                return (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    {language === 'bn'
                      ? `সতর্কতা: আপনার বর্তমান Facebook টোকেনে "${lacking.join(', ')}" অনুমতিটি নেই। Meta Graph Explorer-এ এই পারমিশন টিক দিয়ে নতুন টোকেন নিয়ে Connectors → টোকেন আপডেট করুন, নইলে Facebook এই কাজটি আটকে দেবে।`
                      : `Warning: Your current Facebook token is missing "${lacking.join(', ')}". Add this permission in Meta Graph Explorer and update your token in Connectors, otherwise Meta will reject this action.`}
                  </div>
                );
              })()}

            {action.type === 'gmail_send_email' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.toLabel}
                  </label>
                  <input
                    type="email"
                    required
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.subjectLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {attachDriveFileId && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Paperclip className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {t.attachmentLabel}
                        </p>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {attachDriveFileName || attachDriveFileId}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachDriveFileId(undefined);
                        setAttachDriveFileName(undefined);
                      }}
                      className="min-h-[36px] px-2.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400"
                    >
                      Remove
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.bodyLabel}
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'drive_create_file' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.fileNameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={fileName}
                      onChange={(e) => setFileName(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.fileTypeLabel}
                    </label>
                    <select
                      value={fileType}
                      onChange={(e) =>
                        setFileType(e.target.value as 'google_doc' | 'text' | 'markdown')
                      }
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="google_doc">Google Doc</option>
                      <option value="markdown">Markdown (.md)</option>
                      <option value="text">Text (.txt)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fileContentLabel}
                  </label>
                  <textarea
                    rows={7}
                    required
                    value={fileContent}
                    onChange={(e) => setFileContent(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'facebook_publish_post' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbPageLabel}
                  </label>
                  {facebookPages.length > 0 ? (
                    <select
                      value={fbPageId || facebookPages[0].id}
                      onChange={(e) => {
                        const picked = facebookPages.find((p) => p.id === e.target.value);
                        setFbPageId(e.target.value);
                        if (picked) setFbPageName(picked.name);
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {facebookPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.id})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={`${fbPageName} (${fbPageId})`}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbMessageLabel}
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={fbMessage}
                    onChange={(e) => setFbMessage(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbLinkLabel}
                  </label>
                  <input
                    type="url"
                    value={fbLink}
                    onChange={(e) => setFbLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </>
            )}

            {action.type === 'facebook_update_page_info' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbPageLabel}
                  </label>
                  {facebookPages.length > 0 ? (
                    <select
                      value={fbInfoPageId || facebookPages[0].id}
                      onChange={(e) => {
                        const picked = facebookPages.find((p) => p.id === e.target.value);
                        setFbInfoPageId(e.target.value);
                        setFbInfoPageName(picked?.name || 'Facebook Page');
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {facebookPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.category ? ` (${p.category})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={`${fbInfoPageName} (${fbInfoPageId})`}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {language === 'bn' ? 'পেজের Bio / সংক্ষিপ্ত পরিচিতি (About)' : 'Page Bio / Intro (About)'}
                  </label>
                  <textarea
                    rows={2}
                    maxLength={255}
                    value={fbInfoAbout}
                    onChange={(e) => setFbInfoAbout(e.target.value)}
                    placeholder={language === 'bn' ? 'সর্বোচ্চ ২৫৫ অক্ষরের Bio লিখুন...' : 'Short Page Bio (up to 255 chars)'}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {language === 'bn' ? 'বিস্তারিত বিবরণ (Description)' : 'Detailed Description'}
                  </label>
                  <textarea
                    rows={3}
                    value={fbInfoDesc}
                    onChange={(e) => setFbInfoDesc(e.target.value)}
                    placeholder={language === 'bn' ? 'ঐচ্ছিক...' : 'Optional'}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'ওয়েবসাইট (Website)' : 'Website'}
                    </label>
                    <input
                      type="text"
                      value={fbInfoWebsite}
                      onChange={(e) => setFbInfoWebsite(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'ফোন নম্বর (Phone)' : 'Phone'}
                    </label>
                    <input
                      type="text"
                      value={fbInfoPhone}
                      onChange={(e) => setFbInfoPhone(e.target.value)}
                      placeholder="+880..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'ইমেইল (Email)' : 'Contact Email'}
                    </label>
                    <input
                      type="email"
                      value={fbInfoEmail}
                      onChange={(e) => setFbInfoEmail(e.target.value)}
                      placeholder="contact@example.com"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'ঠিকানা (Address)' : 'Address'}
                    </label>
                    <input
                      type="text"
                      value={fbInfoAddress}
                      onChange={(e) => setFbInfoAddress(e.target.value)}
                      placeholder={language === 'bn' ? 'শহর / ঠিকানা' : 'Street / City'}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              </>
            )}

            {action.type === 'facebook_update_page_photo' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbPageLabel}
                  </label>
                  {facebookPages.length > 0 ? (
                    <select
                      value={fbPhotoPageId || facebookPages[0].id}
                      onChange={(e) => {
                        const picked = facebookPages.find((p) => p.id === e.target.value);
                        setFbPhotoPageId(e.target.value);
                        setFbPhotoPageName(picked?.name || 'Facebook Page');
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {facebookPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.category ? ` (${p.category})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={`${fbPhotoPageName} (${fbPhotoPageId})`}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {language === 'bn' ? 'ছবির ধরন' : 'Photo Type'}
                  </label>
                  <select
                    value={fbPhotoType}
                    onChange={(e) => setFbPhotoType(e.target.value === 'cover' ? 'cover' : 'profile')}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="profile">
                      {language === 'bn' ? 'প্রোফাইল ফটো (Profile Photo / DP)' : 'Profile Photo (Avatar)'}
                    </option>
                    <option value="cover">
                      {language === 'bn' ? 'কভার ফটো (Cover Photo)' : 'Cover Photo'}
                    </option>
                  </select>
                </div>
                {fbPhotoSource === 'drive_image' && fbPhotoDriveId ? (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {language === 'bn' ? 'Google Drive ছবি:' : 'Google Drive Image:'}{' '}
                      <span className="font-semibold">{fbPhotoDriveName || fbPhotoDriveId}</span>
                    </span>
                  </div>
                ) : fbPhotoSource === 'remote_url' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'ছবির URL' : 'Image URL'}
                    </label>
                    <input
                      type="url"
                      required
                      value={fbPhotoRemoteUrl}
                      onChange={(e) => setFbPhotoRemoteUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                ) : (
                  <div className="px-3.5 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200">
                    {language === 'bn'
                      ? 'চ্যাটে সংযুক্ত করা ছবিটি সরাসরি আপনার Facebook পেজে আপলোড হবে।'
                      : 'The image attached in your chat conversation will be uploaded to your Facebook Page.'}
                  </div>
                )}
              </>
            )}

            {action.type === 'facebook_manage_post' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbPageLabel}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={`${fbPostOpPageName} (${fbPostOpPageId})`}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'অ্যাকশন' : 'Operation'}
                    </label>
                    <select
                      value={fbPostOpType}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFbPostOpType(val === 'delete' ? 'delete' : val === 'comment' ? 'comment' : 'edit');
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="edit">{language === 'bn' ? 'পোস্ট এডিট (Edit)' : 'Edit Post'}</option>
                      <option value="comment">{language === 'bn' ? 'কমেন্ট করুন (Comment)' : 'Comment on Post'}</option>
                      <option value="delete">{language === 'bn' ? 'পোস্ট ডিলিট (Delete)' : 'Delete Post'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {language === 'bn' ? 'Post ID' : 'Post ID'}
                    </label>
                    <input
                      type="text"
                      required
                      value={fbPostOpId}
                      onChange={(e) => setFbPostOpId(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono"
                    />
                  </div>
                </div>
                {fbPostOpType !== 'delete' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {fbPostOpType === 'comment'
                        ? language === 'bn'
                          ? 'কমেন্টের লেখা'
                          : 'Comment Text'
                        : language === 'bn'
                        ? 'নতুন পোস্টের লেখা'
                        : 'Updated Post Message'}
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={fbPostOpMsg}
                      onChange={(e) => setFbPostOpMsg(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
              </>
            )}

            {action.type === 'facebook_upload_video' && (
              <>
                {fbVidSource === 'drive_video' && fbVidDriveFileId && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {language === 'bn' ? 'Google Drive ভিডিও:' : 'Google Drive Video:'}{' '}
                      <span className="font-semibold">
                        {fbVidDriveFileName || fbVidDriveFileId}
                      </span>
                    </span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbPageLabel}
                  </label>
                  {facebookPages.length > 0 ? (
                    <select
                      value={fbVidPageId || facebookPages[0].id}
                      onChange={(e) => {
                        const picked = facebookPages.find((p) => p.id === e.target.value);
                        setFbVidPageId(e.target.value);
                        setFbVidPageName(picked?.name || 'Facebook Page');
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {facebookPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.category ? ` (${p.category})` : ''}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      readOnly
                      value={`${fbVidPageName || 'Facebook Page'}${
                        fbVidPageId ? ` (${fbVidPageId})` : ''
                      }`}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbVideoTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    value={fbVidTitle}
                    onChange={(e) => setFbVidTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fbVideoDescLabel}
                  </label>
                  <textarea
                    rows={4}
                    value={fbVidDesc}
                    onChange={(e) => setFbVidDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'linkedin_publish_post' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.liCommentaryLabel}
                  </label>
                  <textarea
                    rows={5}
                    required
                    maxLength={3000}
                    value={liCommentary}
                    onChange={(e) => setLiCommentary(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.liLinkLabel}
                    </label>
                    <input
                      type="url"
                      value={liLink}
                      onChange={(e) => setLiLink(e.target.value)}
                      placeholder="https://..."
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.liVisibilityLabel}
                    </label>
                    <select
                      value={liVisibility}
                      onChange={(e) =>
                        setLiVisibility(e.target.value as 'PUBLIC' | 'CONNECTIONS')
                      }
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="PUBLIC">Public (Anyone)</option>
                      <option value="CONNECTIONS">Connections only</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {action.type === 'linkedin_upload_video' && (
              <>
                {liVidSource === 'drive_video' && liVidDriveFileId && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {language === 'bn' ? 'Google Drive ভিডিও:' : 'Google Drive Video:'}{' '}
                      <span className="font-semibold">
                        {liVidDriveFileName || liVidDriveFileId}
                      </span>
                    </span>
                  </div>
                )}
                {liVidSource === 'remote_url' && liVidRemoteUrl && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900 text-xs text-violet-900 dark:text-violet-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate font-mono">{liVidRemoteUrl}</span>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.liVideoTitleLabel}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={liVidTitle}
                      onChange={(e) => setLiVidTitle(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.liVisibilityLabel}
                    </label>
                    <select
                      value={liVidVisibility}
                      onChange={(e) =>
                        setLiVidVisibility(e.target.value as 'PUBLIC' | 'CONNECTIONS')
                      }
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="PUBLIC">Public (Anyone)</option>
                      <option value="CONNECTIONS">Connections only</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.liCommentaryLabel}
                  </label>
                  <textarea
                    rows={4}
                    value={liVidCommentary}
                    onChange={(e) => setLiVidCommentary(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'telegram_publish_post' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgTargetChatLabel}
                  </label>
                  {telegramChats.length > 0 && (
                    <select
                      value={
                        telegramChats.some((c) => c.id === tgTargetChat || (c.username && `@${c.username}` === tgTargetChat))
                          ? tgTargetChat
                          : '__custom__'
                      }
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          const picked = telegramChats.find((c) => c.id === e.target.value);
                          setTgTargetChat(e.target.value);
                          setTgTargetTitle(picked?.title || '');
                        }
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 mb-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {telegramChats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                          {c.username ? ` (@${c.username})` : ''} · {c.type}
                        </option>
                      ))}
                      <option value="__custom__">
                        {language === 'bn' ? 'অন্য চ্যানেল / @username লিখুন' : 'Custom @username / ID'}
                      </option>
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={tgTargetChat}
                    onChange={(e) => setTgTargetChat(e.target.value)}
                    placeholder="@mychannel, https://t.me/mychannel, or me"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgPostTextLabel}
                  </label>
                  <textarea
                    rows={5}
                    required
                    value={tgPostText}
                    onChange={(e) => setTgPostText(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'telegram_upload_video' && (
              <>
                {tgVidSource === 'drive_video' && tgVidDriveFileId && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {language === 'bn' ? 'Google Drive ভিডিও:' : 'Google Drive Video:'}{' '}
                      <span className="font-semibold">
                        {tgVidDriveFileName || tgVidDriveFileId}
                      </span>
                    </span>
                  </div>
                )}
                {tgVidSource === 'remote_url' && tgVidRemoteUrl && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900 text-xs text-violet-900 dark:text-violet-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate font-mono">{tgVidRemoteUrl}</span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgTargetChatLabel}
                  </label>
                  {telegramChats.length > 0 && (
                    <select
                      value={
                        telegramChats.some((c) => c.id === tgVidTargetChat)
                          ? tgVidTargetChat
                          : '__custom__'
                      }
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          const picked = telegramChats.find((c) => c.id === e.target.value);
                          setTgVidTargetChat(e.target.value);
                          setTgVidTargetTitle(picked?.title || '');
                        }
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 mb-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {telegramChats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                          {c.username ? ` (@${c.username})` : ''} · {c.type}
                        </option>
                      ))}
                      <option value="__custom__">
                        {language === 'bn' ? 'অন্য চ্যানেল / @username লিখুন' : 'Custom @username / ID'}
                      </option>
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={tgVidTargetChat}
                    onChange={(e) => setTgVidTargetChat(e.target.value)}
                    placeholder="@mychannel or me"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.fileNameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={tgVidTitle}
                    onChange={(e) => setTgVidTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgVideoCaptionLabel}
                  </label>
                  <textarea
                    rows={4}
                    maxLength={1024}
                    value={tgVidCaption}
                    onChange={(e) => setTgVidCaption(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'telegram_react_post' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgPostLinkOrChannelLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={tgReactTarget}
                      onChange={(e) => setTgReactTarget(e.target.value)}
                      placeholder="https://t.me/channel/123 or @channel"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgMessageIdLabel}
                    </label>
                    <input
                      type="number"
                      value={tgReactMsgId}
                      onChange={(e) => setTgReactMsgId(e.target.value)}
                      placeholder="Auto from link"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgEmojiLabel}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {QUICK_REACTIONS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setTgReactEmoji(em)}
                        className={`min-w-[44px] min-h-[44px] text-xl rounded-xl border transition-colors ${
                          tgReactEmoji === em
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500'
                            : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                    <input
                      type="text"
                      value={tgReactEmoji}
                      onChange={(e) => setTgReactEmoji(e.target.value)}
                      className="w-20 min-h-[44px] px-3 py-2 text-center text-lg rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    />
                  </div>
                </div>
              </>
            )}

            {action.type === 'telegram_comment_post' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgPostLinkOrChannelLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={tgCommentTarget}
                      onChange={(e) => setTgCommentTarget(e.target.value)}
                      placeholder="https://t.me/channel/123 or @channel"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgMessageIdLabel}
                    </label>
                    <input
                      type="number"
                      value={tgCommentMsgId}
                      onChange={(e) => setTgCommentMsgId(e.target.value)}
                      placeholder="Auto from link"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgCommentTextLabel}
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={tgCommentText}
                    onChange={(e) => setTgCommentText(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'telegram_forward_post' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgFromChannelLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={tgFwdFromTarget}
                      onChange={(e) => setTgFwdFromTarget(e.target.value)}
                      placeholder="https://t.me/channel/123 or @channel"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgMessageIdLabel}
                    </label>
                    <input
                      type="number"
                      value={tgFwdMsgId}
                      onChange={(e) => setTgFwdMsgId(e.target.value)}
                      placeholder="Auto from link"
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgToChatLabel}
                  </label>
                  {telegramChats.length > 0 && (
                    <select
                      value={
                        telegramChats.some((c) => c.id === tgFwdToTarget)
                          ? tgFwdToTarget
                          : '__custom__'
                      }
                      onChange={(e) => {
                        if (e.target.value !== '__custom__') {
                          setTgFwdToTarget(e.target.value);
                        }
                      }}
                      className="w-full min-h-[44px] px-3.5 py-2 mb-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {telegramChats.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                          {c.username ? ` (@${c.username})` : ''} · {c.type}
                        </option>
                      ))}
                      <option value="__custom__">
                        {language === 'bn' ? 'অন্য চ্যানেল / @username' : 'Custom @username / ID'}
                      </option>
                    </select>
                  )}
                  <input
                    type="text"
                    required
                    value={tgFwdToTarget}
                    onChange={(e) => setTgFwdToTarget(e.target.value)}
                    placeholder="me or @mychannel"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </>
            )}

            {action.type === 'telegram_manage_message' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgTargetChatLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={tgManageTargetChat}
                      onChange={(e) => setTgManageTargetChat(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgMessageIdLabel}
                    </label>
                    <input
                      type="number"
                      required
                      value={tgManageMsgId}
                      onChange={(e) => setTgManageMsgId(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.tgManageOpLabel}
                  </label>
                  <select
                    value={tgManageOp}
                    onChange={(e) =>
                      setTgManageOp(e.target.value as 'pin' | 'unpin' | 'delete' | 'edit')
                    }
                    className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="pin">Pin Message</option>
                    <option value="unpin">Unpin Message</option>
                    <option value="edit">Edit Message</option>
                    <option value="delete">Delete Message</option>
                  </select>
                </div>
                {tgManageOp === 'edit' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.tgManageNewTextLabel}
                    </label>
                    <textarea
                      rows={4}
                      required
                      value={tgManageNewText}
                      onChange={(e) => setTgManageNewText(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 leading-relaxed"
                    />
                  </div>
                )}
              </>
            )}

            {action.type === 'custom_webhook_send' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.webhookTargetLabel}
                  </label>
                  <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {whConnectorName}
                    </p>
                    <p className="font-mono text-slate-600 dark:text-slate-400 break-all">
                      {whUrl}
                    </p>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.webhookPayloadLabel}
                  </label>
                  <textarea
                    rows={6}
                    required
                    value={whPayloadJson}
                    onChange={(e) => setWhPayloadJson(e.target.value)}
                    className="w-full px-3.5 py-2.5 font-mono text-xs rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </>
            )}

            {action.type === 'youtube_upload_video' && (
              <>
                {ytSource === 'drive_video' && ytDriveFileId && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {language === 'bn' ? 'Google Drive ভিডিও:' : 'Google Drive Video:'}{' '}
                      <span className="font-semibold">{ytDriveFileName || ytDriveFileId}</span>
                    </span>
                  </div>
                )}
                {ytSource === 'remote_url' && ytRemoteUrl && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900 text-xs text-violet-900 dark:text-violet-200">
                    <Paperclip className="w-4 h-4 shrink-0" />
                    <span className="truncate font-mono">{ytRemoteUrl}</span>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.ytTitleLabel}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={ytTitle}
                      onChange={(e) => setYtTitle(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.ytPrivacyLabel}
                    </label>
                    <select
                      value={ytPrivacy}
                      onChange={(e) =>
                        setYtPrivacy(e.target.value as 'private' | 'unlisted' | 'public')
                      }
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="private">Private</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="public">Public</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.ytDescLabel}
                  </label>
                  <textarea
                    rows={4}
                    value={ytDesc}
                    onChange={(e) => setYtDesc(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.ytTagsLabel}
                  </label>
                  <input
                    type="text"
                    value={ytTagsText}
                    onChange={(e) => setYtTagsText(e.target.value)}
                    placeholder="ai, animation, tutorial"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </>
            )}

            {action.type === 'schedule_create_task' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.schedTitleLabel}
                  </label>
                  <input
                    type="text"
                    required
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.schedFrequencyLabel}
                    </label>
                    <select
                      value={schedFrequency}
                      onChange={(e) => setSchedFrequency(e.target.value as ScheduleFrequency)}
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="once">
                        {language === 'bn' ? 'একবার (Once)' : 'Once'}
                      </option>
                      <option value="daily">
                        {language === 'bn' ? 'প্রতিদিন (Daily)' : 'Daily'}
                      </option>
                      <option value="weekly">
                        {language === 'bn' ? 'সাপ্তাহিক (Weekly)' : 'Weekly'}
                      </option>
                      <option value="interval">
                        {language === 'bn' ? 'বিরতি (Interval)' : 'Interval'}
                      </option>
                    </select>
                  </div>

                  {schedFrequency === 'once' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t.schedDateLabel}
                      </label>
                      <input
                        type="date"
                        value={schedDate}
                        onChange={(e) => setSchedDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                  )}

                  {schedFrequency !== 'interval' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t.schedTimeLabel}
                      </label>
                      <input
                        type="time"
                        required
                        value={schedTime}
                        onChange={(e) => setSchedTime(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t.schedIntervalLabel}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10080}
                        required
                        value={schedInterval}
                        onChange={(e) => setSchedInterval(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t.schedModeLabel}
                    </label>
                    <select
                      value={schedMode}
                      onChange={(e) => setSchedMode(e.target.value as ScheduleExecutionMode)}
                      className="w-full min-h-[44px] px-3 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="ai_autonomous">
                        {language === 'bn' ? 'AI স্বয়ংক্রিয় (সব কানেক্টর)' : 'AI Autonomous'}
                      </option>
                      <option value="telegram_post">Telegram Post</option>
                      <option value="facebook_post">Facebook Page Post</option>
                      <option value="linkedin_post">LinkedIn Post</option>
                      <option value="gmail_send">Gmail Send</option>
                      <option value="webhook_trigger">Custom Webhook</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <div className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-center">
                      Timezone: {schedTzName || 'Local'}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t.schedPromptLabel}
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={schedPrompt}
                    onChange={(e) => setSchedPrompt(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 leading-relaxed"
                  />
                </div>
              </>
            )}

            {action.type === 'schedule_manage_task' && (
              <>
                <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-sm">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {schedManageTitle}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    ID: {schedManageJobId}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {language === 'bn' ? 'অপারেশন' : 'Operation'}
                  </label>
                  <select
                    value={schedManageOp}
                    onChange={(e) =>
                      setSchedManageOp(
                        e.target.value as 'pause' | 'resume' | 'run_now' | 'delete'
                      )
                    }
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="pause">
                      {language === 'bn' ? 'বিরতি দিন (Pause)' : 'Pause Schedule'}
                    </option>
                    <option value="resume">
                      {language === 'bn' ? 'চালু করুন (Resume)' : 'Resume Schedule'}
                    </option>
                    <option value="run_now">
                      {language === 'bn' ? 'এখনই চালান (Run Now)' : 'Run Now'}
                    </option>
                    <option value="delete">
                      {language === 'bn' ? 'ডিলিট করুন (Delete)' : 'Delete Schedule'}
                    </option>
                  </select>
                </div>
              </>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-5 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 shrink-0">
            <button
              type="button"
              disabled={isExecuting}
              onClick={() => onCancel(action.id)}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={isExecuting}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-medium rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white transition-colors whitespace-nowrap"
            >
              {isExecuting ? t.sending : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
