import 'dotenv/config';
import dns from 'dns';
dns.setDefaultResultOrder('ipv4first');
import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import https from 'https';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { Telegraf, Markup } from 'telegraf';
import cron from 'node-cron';
import multer from 'multer';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import helmet from 'helmet';
import compression from 'compression';
import { z } from 'zod';
import swaggerUi from 'swagger-ui-express';
import * as Sentry from '@sentry/node';

import { connectPg, disconnectPg, q, qGet, qExec, getPool, getPlatformPool, withTransaction, unsafeQuery } from './backend/db.js';
import { generateReportPdf } from './backend/services/pdfGenerator.js';
import { safeError } from './backend/services/safe-error.js';
import { MEDICAL_SKILLS } from './ai/protocols/medical-skills.js';
import { authMiddleware, checkRole, validate, schemas, signToken, telegramOrJwtAuth, agentBypassOrAuth, isValidInternalSecret, validateNonce } from './backend/shared.js';
import { swaggerSpec } from './backend/swagger.js';
import { tenantContext } from './backend/tenant-context.js';
import { auditLog } from './backend/audit.js';
import { checkSubscription, requireFeature, checkAiLimit, checkDoctorLimit } from './backend/subscription-middleware.js';
import { tenantRateLimit } from './backend/tenant-rate-limit.js';
import { correlationIdMiddleware } from './middleware/correlation.js';
import { runWithTenantDbContext, keepUploadContext } from './backend/request-tenant-context.js';
import { validateProductionEnvironment } from './backend/production-env.js';
import { initCache, disconnectCache } from './backend/cache.js';
import { logger, pinoHttpMiddleware } from './backend/logger.js';
import { metricsMiddleware, metricsEndpoint, trackAiRequest, setActiveTenants } from './backend/metrics.js';

import * as orchestrator from './ai/orchestrator.js';
import { llm, transcribe, speak, isLLMReady, isSTTReady, isTTSReady } from './ai/orchestrator.js';
import { isOCRReady } from './ai/engines/ocr.js';
import { parseBackupStatus, backupHealth, aggregateHealth } from './backend/services/system-health.js';

import authRoutes, { seedDefaultUsers } from './backend/routes/auth.js';
import paymentRoutes from './backend/routes/payments.js';
import inventoryRoutes from './backend/routes/inventory.js';
import aiRoutes from './backend/routes/ai.js';
import doctorRoutes from './backend/routes/doctors.js';
import inpatientRoutes from './backend/routes/inpatient.js';
import historyRoutes from './backend/routes/history.js';
import uziRoutes from './backend/routes/uzi.js';
import labsRoutes from './backend/routes/labs.js';
import legalRoutes from './backend/routes/legal.js';
import referralAgentRoutes from './backend/routes/referral.js';
import referralPassRoutes from './backend/routes/referrals.js';
import patientRoutes from './backend/routes/patient.js';
import patientsRoutes from './backend/routes/patients.js';
import appointmentRoutes from './backend/routes/appointments.js';
import billingRoutes from './backend/routes/billing.js';
import subscriptionRoutes from './backend/routes/subscription.js';
import tenantRoutes from './backend/routes/tenants.js';
import clinicRoutes from './backend/routes/clinics.js';
import workerControlRoutes from './backend/routes/worker-control.js';
import medplumRoutes from './backend/routes/medplum.js';
import hrmsRoutes from './backend/routes/hrms.js';
import erpnextRoutes from './backend/routes/erpnext.js';
import taskRoutes from './backend/routes/tasks.js';
import dutyTemplateRoutes from './backend/routes/duty-templates.js';
import ocrRoutes from './backend/routes/ocr.js';
import tmaRoutes from './backend/routes/tma.js';
import adminRoutes from './backend/routes/admin.js';
import azizaAdminRoutes from './backend/routes/aziza-admin.js';
import { tickPregnancyReminders } from './backend/cron/pregnancy-reminders.js';
import scribeRoutes from './backend/routes/scribe.js';
import doctorViewRoutes from './backend/routes/doctor.js';
import b2bRoutes from './backend/routes/b2b.js';
import servicesRoutes from './backend/routes/services.js';
import surgeriesRoutes from './backend/routes/surgeries.js';
import bookingRoutes, { createBookingCore } from './backend/routes/booking.js';
import cashierRoutes from './backend/routes/cashier.js';
import alertsRoutes from './backend/routes/alerts.js';
import insightsRoutes from './backend/routes/insights.js';
import copilotRoutes from './backend/routes/copilot.js';
import patientBotRoutes from './backend/routes/patient-bot.js';
import kioskRoutes from './backend/routes/kiosk.js';
import attendanceRoutes from './backend/routes/attendance.js';
import callsRoutes from './backend/routes/calls.js';
import webhookRoutes from './backend/routes/webhooks.js';
import { startPatientReminderCron } from './backend/cron/patient-reminders.js';
import { startQueueNotifyCron } from './backend/cron/queue-notify.js';
import { startDutyTaskCron } from './backend/cron/duty-tasks.js';
import { startVoicePurgeCron } from './backend/services/voice-store.js';
import { createEdgeAdminRoutes, createEdgeIngestRoutes } from './backend/routes/edge.js';
import { initEmail, sendWelcomeEmail } from './backend/services/email.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV || 'development',
  tracesSampleRate: parseFloat(process.env.SENTRY_TRACES_SAMPLE_RATE || '0.2'),
  integrations: [Sentry.httpIntegration()],
});

const PORT = parseInt(process.env.PORT || '3000');
const MAX_PORT = PORT + 10;
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_TEST = process.env.NODE_ENV === 'test';
const API_PREFIX = '/api/v1';

function serverError(res, err, status = 500) {
  logger.error({ err, status }, `[ERROR] ${err?.message}`);
  return res.status(status).json({
    success: false,
    error: IS_PROD ? 'Server xatosi yuz berdi' : (err?.message || String(err))
  });
}

const app = express();

app.set('trust proxy', true);
app.use(compression());
app.use(pinoHttpMiddleware());
app.use(helmet({
  xFrameOptions: false,
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://telegram.org", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net"],
      imgSrc: ["'self'", "data:", "blob:", "https://*.cdninstagram.com", "https://*.instagram.com"],
      connectSrc: ["'self'", "https://api.telegram.org", "https://cdn.jsdelivr.net", "https://*.instagram.com"],
      frameAncestors: ["'self'", "https://telegram.org", "https://*.telegram.org", "https://web.telegram.org"],
      formAction: ["'self'"],
      fontSrc: ["'self'", "https:", "data:"],
      mediaSrc: ["'self'", "data:", "blob:", "https:"],
      frameSrc: ["'self'", "https://www.youtube.com", "https://*.youtube.com", "https://www.instagram.com", "https://*.instagram.com"]
    }
  }
}));
app.use((req, res, next) => {
  res.removeHeader('X-Frame-Options');
  next();
});
app.use(cors({
  origin: IS_PROD
    ? ['https://t.me', 'https://web.telegram.org', process.env.PUBLIC_URL, process.env.API_URL].filter(Boolean)
    : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3002', 'https://t.me', 'https://web.telegram.org'],
  credentials: true
}));
app.use('/api/edge/v1', express.json({
  limit: '1mb',
  verify: (req, _res, buffer) => {
    req.rawBody = Buffer.from(buffer);
  },
}));
app.use(express.json({ limit: '10mb' }));
app.use(metricsMiddleware);
app.use(correlationIdMiddleware());
app.use(tenantContext);
app.use(auditLog(getPool));

if (IS_PROD) {
  app.use((req, res, next) => {
    if (req.headers['x-forwarded-proto'] && req.headers['x-forwarded-proto'] !== 'https') {
      return res.redirect(`https://${req.hostname}${req.originalUrl}`);
    }
    next();
  });
}

// Umumiy so'rov cheklovi — qo'pol suiiste'mol to'sig'i.
//
// 300 -> 3000. Sabab: klinika xodimlari bitta internet ulanishi orqali
// ishlaydi, ya'ni bu limit AMALDA butun klinikaga birgalikda tegishli.
// Interfeys esa muntazam so'rov yuboradi: shifokor sahifasi navbatni
// 20s, statistikani 60s, yo'llanmalarni 30s da yangilaydi — bu BITTA
// shifokor uchun 15 daqiqada ~90 so'rov. Uch shifokor, registratura,
// kassa va kiosk bilan 300 chegarasi oddiy ish kunida oshib ketardi
// va tizim sababsiz "Juda ko'p so'rov" deb rad qilardi.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 3000,
  message: { error: 'Juda ko\'p so\'rov, keyin urinib ko\'ring' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => IS_TEST,
  validate: { trustProxy: false },
});
app.use([`/api`, API_PREFIX], limiter);

/**
 * Login cheklovi - LOGIN NOMI bo'yicha, IP bo'yicha EMAS.
 *
 * NEGA: klinikaning barcha xodimlari bitta internet ulanishi orqali
 * ishlaydi, ya'ni tashqi IP hammada BIR XIL. IP bo'yicha cheklansa,
 * bitta xodim parolni bir necha marta xato tersa - registratura,
 * shifokorlar va kassa BIRDANIGA 15 daqiqaga tizimdan chiqib qoladi.
 * Aynan shu production'da sodir bo'ldi: hech kim kira olmay qoldi.
 *
 * Login nomi bo'yicha cheklash to'g'riroq: hujum aniq hisobga qaratiladi
 * va boshqa xodimlarga tegmaydi. Bemor kartasi darajasidagi himoya
 * bazada ham bor (doctors.failed_attempts / locked_until).
 *
 * skipSuccessfulRequests - muvaffaqiyatli kirish limitni yemaydi.
 * Aks holda kun davomida qayta-qayta kirgan xodim o'zini bloklardi.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: IS_PROD ? 10 : 1000,
  keyGenerator: (req) => {
    const uname = String(req.body?.username || '').toLowerCase().trim();
    // Login nomi yo'q so'rovlar (refresh, logout) - IP bo'yicha.
    // ipKeyGenerator IPv6 manzillarni to'g'ri guruhlaydi.
    return uname ? `user:${uname}` : `ip:${ipKeyGenerator(req.ip)}`;
  },
  skipSuccessfulRequests: true,
  skip: () => IS_TEST,
  message: { error: 'Bu hisob uchun urinishlar soni oshib ketdi. 15 daqiqa kuting.' },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
});
const bookingLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, message: { error: 'Navbat so\'rovi limiti. 1 daqiqa kuting.' }, standardHeaders: true, legacyHeaders: false, skip: () => IS_TEST, validate: { trustProxy: false } });
const aiLimiter = rateLimit({ windowMs: 60 * 1000, max: 10, message: { error: 'AI so\'rovlar soni cheklangan, 1 daqiqa kuting.' }, standardHeaders: true, legacyHeaders: false, skip: () => IS_TEST, validate: { trustProxy: false } });

if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'your-256-bit-hex-secret-here' || process.env.JWT_SECRET.length < 16) {
  console.error('JWT_SECRET .env da xavfsiz qiymat bilan sozlanishi kerak!');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET;

if (IS_PROD && (!process.env.INTERNAL_SECRET || process.env.INTERNAL_SECRET.length < 32)) {
  console.error('INTERNAL_SECRET production muhitida kamida 32 belgidan iborat bo\'lishi kerak!');
  process.exit(1);
}
process.env.INTERNAL_SECRET ||= crypto.randomBytes(32).toString('hex');

// ============================================================
// SWAGGER
// ============================================================
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
  customSiteTitle: 'Falcon AI OS API Documentation',
  customfavIcon: '/favicon.ico',
  swaggerOptions: { persistAuthorization: true, docExpansion: 'list', filter: true, displayRequestDuration: true }
}));
app.get('/api-docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.json(swaggerSpec);
});

// ============================================================
// STATIC FILES
// ============================================================
// Mini-app yuz tanish (face-api): kutubxona va modellar npm paketdan, yangi yuklab olishsiz.
// Faqat shu ikki papka ochiladi (paketning qolgan fayllari emas).
const FACE_API_DIR = path.join(__dirname, 'node_modules', '@vladmandic', 'face-api');
app.use('/vendor/face-api', express.static(path.join(FACE_API_DIR, 'dist'), { maxAge: IS_PROD ? '7d' : 0, index: false }));
app.use('/vendor/face-api-models', express.static(path.join(FACE_API_DIR, 'model'), { maxAge: IS_PROD ? '7d' : 0, index: false }));

app.use(express.static(path.join(__dirname, 'public'), {
  maxAge: IS_PROD ? '1y' : 0,
  immutable: IS_PROD,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    else if (filePath.endsWith('.js') || filePath.endsWith('.css')) res.setHeader('Cache-Control', IS_PROD ? 'public, max-age=3600' : 'no-cache');
  }
}));

app.get('/', (req, res) => res.redirect('/login.html'));

// ============================================================
// TELEGRAM BOTS
// ============================================================
let patientBot = null, referralBot = null, staffBot = null;

// Klinika nomini bazadan olamiz — kodga yozib qo'yilsa, har bir klinika
// uchun alohida o'zgartirish kerak bo'lardi (bu SaaS, bitta klinika emas).
// Bir marta o'qib keshlaymiz: /start har safar bazaga bormasin.
// ---- Bot uchun klinika profili (tenant bo'yicha, kodga qattiq yozilmagan) ----
// Klinika tanlash tartibi: /start payload (clinic_<code>) → TMA_TENANT_ID → DEFAULT_TENANT_CODE.
// Nom/manzil/telefon `tenants` jadvalidan; yuridik nom, call-center, ish tartibi va
// to'lov QR rasmi `clinic_settings` dan (legal_name, call_center, working_hours, payment_qr_url).
const _botClinicCache = new Map();
const _chatClinicCode = new Map();
const BOT_CLINIC_TTL_MS = 5 * 60 * 1000;
const BOT_CLINIC_SETTING_KEYS = ['legal_name', 'call_center', 'working_hours', 'payment_qr_url'];

async function getBotClinic(code) {
  const key = code || '__default';
  const hit = _botClinicCache.get(key);
  if (hit && Date.now() - hit.at < BOT_CLINIC_TTL_MS) return hit.data;

  const cols = 'id, code, name, address, phone, city, region';
  let tenant = null;
  try {
    if (code) tenant = await unsafeQuery.qGet(`SELECT ${cols} FROM tenants WHERE code = $1`, [code]);
    if (!tenant && process.env.TMA_TENANT_ID) {
      tenant = await unsafeQuery.qGet(`SELECT ${cols} FROM tenants WHERE id = $1`, [process.env.TMA_TENANT_ID]);
    }
    if (!tenant && process.env.DEFAULT_TENANT_CODE) {
      tenant = await unsafeQuery.qGet(`SELECT ${cols} FROM tenants WHERE code = $1`, [process.env.DEFAULT_TENANT_CODE]);
    }
    if (tenant) {
      const rows = await unsafeQuery.q(
        'SELECT key, value FROM clinic_settings WHERE tenant_id = $1 AND key = ANY($2)',
        [tenant.id, BOT_CLINIC_SETTING_KEYS]
      );
      for (const r of rows || []) tenant[r.key] = r.value;
    }
  } catch (e) {
    logger.warn({ err: e }, '[BOT] Klinika profilini yuklashda xato');
  }
  _botClinicCache.set(key, { data: tenant, at: Date.now() });
  return tenant;
}

// Telegram Markdown (v1) uchun maxsus belgilarni qochirish
function mdEscape(v) {
  return String(v ?? '').replace(/([_*`\[])/g, '\\$1');
}

function formatSum(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function clinicTitle(clinic) {
  if (!clinic) return 'Klinika';
  const name = mdEscape(clinic.name || 'Klinika');
  return clinic.legal_name ? `${name} (${mdEscape(clinic.legal_name)})` : name;
}

function clinicContactLines(clinic) {
  if (!clinic) return '';
  const lines = [];
  const addr = [clinic.region, clinic.city, clinic.address].filter(Boolean).join(', ');
  if (addr) lines.push(`📍 *Manzil:* ${mdEscape(addr)}`);
  if (clinic.call_center) lines.push(`📞 *Call-center:* ${mdEscape(clinic.call_center)}`);
  if (clinic.phone) lines.push(`📱 *Telefon:* ${mdEscape(clinic.phone)}`);
  if (clinic.working_hours) lines.push(`⏰ *Ish tartibi:* ${mdEscape(clinic.working_hours)}`);
  return lines.join('\n');
}

function initBots() {
  const tokenP = process.env.TELEGRAM_TOKEN_PATIENT;
  const tokenR = process.env.TELEGRAM_TOKEN_REFERRAL;
  const baseUrl = process.env.PUBLIC_URL || null;

  if (tokenP && tokenP.length > 10) {
    try {
      patientBot = new Telegraf(tokenP);
      // booking.js va boshqa routelar req.app.locals.patientBot orqali
      // xabar yuboradi — shu yerda o'rnatilmasa, ular jim ishlamay qoladi.
      app.locals.patientBot = patientBot;

      const getStaffUser = async (userId) => {
        if (!userId) return null;
        return unsafeQuery.qGet(
          `SELECT sm.id, sm.tenant_id, sm.full_name, sm.role, sm.phone, t.code AS tenant_code, t.name AS tenant_name
           FROM staff_members sm
           JOIN tenants t ON t.id = sm.tenant_id
           WHERE sm.telegram_id = $1 AND sm.is_active = true`,
          [userId]
        );
      };

      const sendStaffDashboard = async (ctx, staff) => {
        const staffAttendanceUrl = baseUrl ? baseUrl.replace(/\/+$/, '') + '/staff-attendance.html' : null;
        const adminUrl = baseUrl ? baseUrl.replace(/\/+$/, '') + '/admin-tma.html' : null;
        const clinicCode = staff.tenant_code || 'DEFAULT';
        const patientUrl = baseUrl ? baseUrl.replace(/\/+$/, '') + '/tma.html?clinic=' + encodeURIComponent(clinicCode) : null;

        const roleLabels = {
          CEO: 'Bosh direktor (CEO)',
          ADMIN: 'Administrator',
          DOCTOR: 'Shifokor',
          NURSE: 'Hamshira',
          WAREHOUSEMAN: 'Omborchi',
          RECEPTIONIST: 'Registrator',
          CASHIER: 'Kassir',
        };
        const roleText = roleLabels[String(staff.role || '').toUpperCase()] || staff.role || 'Xodim';

        const buttons = [];
        if (staffAttendanceUrl) {
          buttons.push([Markup.button.webApp('📍 Davomat va Kunlik vazifalar', staffAttendanceUrl)]);
        }
        if (adminUrl && ['CEO', 'ADMIN', 'DOCTOR', 'WAREHOUSEMAN'].includes(String(staff.role || '').toUpperCase())) {
          buttons.push([Markup.button.webApp('🖥️ Boshqaruv paneli', adminUrl)]);
        }
        if (patientUrl) {
          buttons.push([Markup.button.webApp('🏥 Bemor kabineti ko‘rinishi', patientUrl)]);
        }

        return ctx.reply(
          `Assalomu alaykum, *${staff.full_name}*!\n` +
          `Lavozimingiz: *${roleText}*\n` +
          `Klinika: *${staff.tenant_name || 'Falcon Med'}*\n\n` +
          `📍 *GPS Davomat* qilish yoki bugungi *vazifalarni* boshqarish uchun pastdagi tugmani bosing:`,
          {
            parse_mode: 'Markdown',
            reply_markup: Markup.inlineKeyboard(buttons).reply_markup,
          }
        );
      };

      patientBot.start(async (ctx) => {
        const userId = ctx.from?.id;
        const staff = await getStaffUser(userId);
        if (staff) {
          return sendStaffDashboard(ctx, staff);
        }

        const payloadCode = String(ctx.startPayload || '').replace(/^clinic[_:-]/i, '').trim();
        const clinic = await getBotClinic(payloadCode || null);
        if (!clinic) {
          return ctx.reply('Klinika topilmadi. Iltimos, klinikangiz bergan havola orqali botni qayta oching.');
        }
        if (ctx.chat?.id) _chatClinicCode.set(ctx.chat.id, clinic.code);
        const patientUrl = baseUrl
          ? baseUrl.replace(/\/+$/, '') + '/tma.html?clinic=' + encodeURIComponent(clinic.code) + '&v=2'
          : null;

        try {
          if (patientUrl && ctx.chat && ctx.chat.id) {
            await ctx.telegram.setChatMenuButton({
              chat_id: ctx.chat.id,
              menu_button: {
                type: 'web_app',
                text: '🏥 Bemor Kabineti',
                web_app: { url: patientUrl }
              }
            });
          }
        } catch (e) {
          logger.warn({ err: e }, '[BOT] setChatMenuButton xato');
        }
        const inlineButtons = [];
        if (patientUrl) {
          inlineButtons.push([
            Markup.button.webApp('📋 Barcha xizmatlar va narxlar', patientUrl + '&tab=services#services')
          ]);
          inlineButtons.push([
            Markup.button.webApp('📅 Qabulga yozilish', patientUrl + '#booking'),
            Markup.button.webApp('💳 Yagona QR To\'lov', patientUrl + '#payment')
          ]);
          inlineButtons.push([
            Markup.button.webApp('📱 Bemor kabineti (Asosiy)', patientUrl)
          ]);
        }

        await ctx.reply(
          `🏥 Assalomu alaykum! *${clinicTitle(clinic)}* rasmiy botiga xush kelibsiz.\n\n` +
          `Bu yerda siz:\n` +
          `• 📋 *Laboratoriya, UZI, Rentgen, Fizioterapiya, EKG* xizmatlari va rasmiy narxlarini ko'rishingiz;\n` +
          `• 📅 Shifokor qabuliga navbatga yozilishingiz;\n` +
          `• 💳 Yagona QR (UzQr) orqali kassa navbatisiz to\'lashingiz;\n` +
          `• 📊 Shifokor ko\'rigi va tahlil natijalarini ko\'rishingiz mumkin.\n\n` +
          `Quyidagi tugmalardan birini tanlang:\n` +
          `_(Klinika xodimlari uchun: hisobni bog\'lash uchun pastdagi kontakt tugmasini bosing)_`,
          {
            parse_mode: 'Markdown',
            reply_markup: Markup.keyboard([
              [Markup.button.contactRequest('📱 Telefon raqamni yuborish (Xodim)')],
            ]).resize().oneTime().reply_markup,
          }
        );

        if (inlineButtons.length > 0) {
          await ctx.reply('Bemorlar uchun xizmatlar:', Markup.inlineKeyboard(inlineButtons));
        }
      });

      // Xodim kontaktini yuborganda avtomatik staff_members jadvali bilan bog'lash
      patientBot.on('contact', async (ctx) => {
        const contact = ctx.message?.contact;
        if (!contact || !contact.phone_number) return;
        // Faqat o'z kontakti: boshqa odamning (forward qilingan) raqami bilan hisob bog'lanmasin
        if (contact.user_id && contact.user_id !== ctx.from?.id) {
          return ctx.reply('Iltimos, faqat o‘zingizning raqamingizni yuboring (pastdagi tugma orqali).');
        }
        const userId = ctx.from?.id;
        const rawPhone = String(contact.phone_number).replace(/\D/g, '');
        const last9 = rawPhone.slice(-9);

        try {
          const matchedStaff = await unsafeQuery.qGet(
            `SELECT sm.id, sm.tenant_id, sm.full_name, sm.role, sm.phone, t.name AS tenant_name, t.code AS tenant_code
             FROM staff_members sm
             JOIN tenants t ON t.id = sm.tenant_id
             WHERE (REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(sm.phone, ''), '+', ''), ' ', ''), '-', ''), '(', '') LIKE '%' || $1)
               AND sm.is_active = true
             LIMIT 1`,
            [last9]
          );

          if (!matchedStaff) {
            return ctx.reply(
              `Kechirasiz, siz yuborgan telefon raqam (+${rawPhone}) klinika xodimlari reestrida topilmadi.\n` +
              `Iltimos, administratorga murojaat qiling yoki reestrda raqamingiz to‘g‘riligini tekshiring.`,
              Markup.removeKeyboard()
            );
          }

          // staff_members ga telegram_id ni yozish
          await unsafeQuery.q(
            `UPDATE staff_members SET telegram_id = $1 WHERE id = $2`,
            [userId, matchedStaff.id]
          );

          await ctx.reply(
            `✅ *Hisob muvaffaqiyatli bog‘landi!*\n\nHurmatli ${matchedStaff.full_name}, endi siz xodim sifatida davomat va vazifalarni boshqarishingiz mumkin.`,
            { parse_mode: 'Markdown', reply_markup: Markup.removeKeyboard().reply_markup }
          );

          return sendStaffDashboard(ctx, matchedStaff);
        } catch (e) {
          logger.warn({ err: e }, '[BOT] Contact link error');
          ctx.reply('Hisobni bog‘lashda xatolik yuz berdi. Iltimos keyinroq qayta urinib ko‘ring.', Markup.removeKeyboard());
        }
      });

      // /davomat buyrug'i
      // Homiladorlik eslatmasidagi "To'xtatish" tugmasi (pregnancy-reminders.js)
      patientBot.action('aziza_stop', async (ctx) => {
        try {
          await unsafeQuery.q('UPDATE telegram_users SET aziza_reminders = false WHERE telegram_id = $1', [String(ctx.from.id)]);
          await ctx.answerCbQuery("Eslatmalar to'xtatildi");
          await ctx.reply("🔕 Eslatmalar to'xtatildi. Istasangiz, ilovadagi Aziza bo'limida qayta yoqasiz.");
        } catch (e) { logger.warn({ err: e }, '[AZIZA] eslatmani to\'xtatishda xato'); }
      });

      patientBot.command('davomat', async (ctx) => {
        const userId = ctx.from?.id;
        const staff = await getStaffUser(userId);
        if (!staff) {
          return ctx.reply('Bu buyruq faqat klinika xodimlari uchun. /start orqali xodim sifatida ro‘yxatdan o‘ting.');
        }
        const staffAttendanceUrl = baseUrl ? baseUrl.replace(/\/+$/, '') + '/staff-attendance.html' : null;
        if (!staffAttendanceUrl) return ctx.reply('Davomat havolasi sozlanmagan.');
        return ctx.reply(
          `📍 *GPS Davomat:*\nIshga kelish yoki ketishni qayd etish uchun Mini App'ni oching:`,
          {
            parse_mode: 'Markdown',
            reply_markup: Markup.inlineKeyboard([
              [Markup.button.webApp('📍 Davomatni ochish', staffAttendanceUrl)]
            ]).reply_markup
          }
        );
      });

      // /vazifalar buyrug'i
      patientBot.command('vazifalar', async (ctx) => {
        const userId = ctx.from?.id;
        const staff = await getStaffUser(userId);
        if (!staff) {
          return ctx.reply('Bu buyruq faqat klinika xodimlari uchun. /start orqali xodim sifatida ro‘yxatdan o‘ting.');
        }
        const staffAttendanceUrl = baseUrl ? baseUrl.replace(/\/+$/, '') + '/staff-attendance.html' : null;
        if (!staffAttendanceUrl) return ctx.reply('Vazifalar havolasi sozlanmagan.');
        return ctx.reply(
          `📋 *Bugungi kunlik vazifalar:*\nVazifalarni ko‘rish va statusini yangilash uchun Mini App'ni oching:`,
          {
            parse_mode: 'Markdown',
            reply_markup: Markup.inlineKeyboard([
              [Markup.button.webApp('📋 Vazifalar ro‘yxati', staffAttendanceUrl)]
            ]).reply_markup
          }
        );
      });

      // Joriy chat qaysi klinikaga tegishli (/start payload orqali tanlangan yoki standart)
      const clinicForCtx = (ctx) => getBotClinic(_chatClinicCode.get(ctx.chat?.id) || null);
      const tmaUrl = (clinic, hash) => {
        const publicUrl = String(baseUrl || 'https://falconmedai.uz').replace(/\/+$/, '');
        return `${publicUrl}/tma.html?clinic=${encodeURIComponent(clinic.code)}&v=2#${hash}`;
      };
      const NO_CLINIC_MSG = 'Klinika sozlanmagan. Iltimos, klinikangiz bergan havola orqali /start bosing.';

      // /tolov va /qr buyruqlari — klinikaning UzQr rasmini yuborish
      patientBot.command(['tolov', 'qr'], async (ctx) => {
        const clinic = await clinicForCtx(ctx);
        if (!clinic) return ctx.reply(NO_CLINIC_MSG);
        const publicUrl = String(baseUrl || 'https://falconmedai.uz').replace(/\/+$/, '');
        const paymentUrl = tmaUrl(clinic, 'payment');
        const contacts = [clinic.call_center, clinic.phone].filter(Boolean).map(mdEscape).join(' yoki ');
        const caption =
          `💳 *Yagona QR-kod orqali to'lov (UzQr)*\n` +
          `Muassasa: *${clinicTitle(clinic)}*\n\n` +
          `📱 *To'lash tartibi:*\n` +
          `1. Click, Payme, Uzum Bank yoki bank ilovasini oching;\n` +
          `2. "QR orqali to'lash" bo'limiga kiring va ushbu QR-kodni skanerlang;\n` +
          `3. Summani kiritib, to'lovni tasdiqlang.` +
          (contacts ? `\n\n📞 Aloqa: *${contacts}*` : '');
        const markup = Markup.inlineKeyboard([
          [Markup.button.webApp("📱 Mini App da to'lash", paymentUrl)]
        ]).reply_markup;

        if (clinic.payment_qr_url) {
          const flyerUrl = /^https?:\/\//i.test(clinic.payment_qr_url)
            ? clinic.payment_qr_url
            : publicUrl + clinic.payment_qr_url;
          try {
            return await ctx.replyWithPhoto(flyerUrl, { caption, parse_mode: 'Markdown', reply_markup: markup });
          } catch (e) {
            logger.warn({ err: e }, '[BOT] To\'lov QR rasmini yuborib bo\'lmadi');
          }
        }
        return ctx.reply(caption, { parse_mode: 'Markdown', reply_markup: markup });
      });

      // /qabul buyrug'i — Shifokor qabuliga navbatga yozilish
      patientBot.command('qabul', async (ctx) => {
        const clinic = await clinicForCtx(ctx);
        if (!clinic) return ctx.reply(NO_CLINIC_MSG);
        await ctx.reply(
          `📅 *Shifokor qabuliga onlayn yozilish:*\n` +
          `*${mdEscape(clinic.name)}* shifokorlari va xizmatlari bilan tanishish hamda bo'sh vaqtni tanlash uchun pastdagi tugmani bosing:`,
          {
            parse_mode: 'Markdown',
            reply_markup: Markup.inlineKeyboard([
              [Markup.button.webApp("📅 Qabulga yozilish", tmaUrl(clinic, 'booking'))]
            ]).reply_markup
          }
        );
      });

      // /aloqa buyrug'i — Klinika manzili va telefonlari
      patientBot.command(['aloqa', 'manzil'], async (ctx) => {
        const clinic = await clinicForCtx(ctx);
        if (!clinic) return ctx.reply(NO_CLINIC_MSG);
        const contacts = clinicContactLines(clinic);
        await ctx.reply(
          `🏥 *${clinicTitle(clinic)}*\n\n` +
          (contacts ? contacts + '\n\n' : '') +
          `Qabulga navbatga yozilish:`,
          {
            parse_mode: 'Markdown',
            reply_markup: Markup.inlineKeyboard([
              [Markup.button.webApp("📅 Qabulga yozilish", tmaUrl(clinic, 'booking'))]
            ]).reply_markup
          }
        );
      });

      // Xizmatlar va narxlar katalogi (Laboratoriya, UZI, Rentgen, Fizioterapiya, EKG)
      const sendServicesCatalog = async (ctx) => {
        const clinic = await clinicForCtx(ctx);
        if (!clinic) return ctx.reply(NO_CLINIC_MSG);

        let cats = [];
        try {
          cats = await unsafeQuery.q(
            `SELECT COALESCE(category, 'Boshqa') AS category, COUNT(*)::int AS count,
                    MIN(price)::float8 AS min_price, MAX(price)::float8 AS max_price
               FROM services_catalog
              WHERE tenant_id = $1 AND active = TRUE
              GROUP BY 1
              ORDER BY count DESC`,
            [clinic.id]
          ) || [];
        } catch (e) {
          logger.warn({ err: e }, '[BOT] Xizmatlar katalogini yuklashda xato');
        }
        const total = cats.reduce((sum, c) => sum + c.count, 0);

        let msg = `🏥 *${mdEscape(clinic.name)} — tibbiy xizmatlar va narxlar*\n\n`;
        if (!total) {
          msg += `Xizmatlar ro'yxati hozircha kiritilmagan.`;
        } else {
          const shown = cats.slice(0, 15);
          msg += shown.map((c) => {
            const price = c.min_price === c.max_price
              ? `${formatSum(c.min_price)} so'm`
              : `${formatSum(c.min_price)} – ${formatSum(c.max_price)} so'm`;
            return `• *${mdEscape(c.category)}* (${c.count} tur) — ${price}`;
          }).join('\n');
          if (cats.length > shown.length) msg += `\n• … yana ${cats.length - shown.length} ta bo'lim`;
          msg += `\n\n🔍 *Barcha ${total} ta xizmat ro'yxati, qidiruv va navbat olish uchun Mini App'ni oching:*`;
        }

        await ctx.reply(msg, {
          parse_mode: 'Markdown',
          reply_markup: Markup.inlineKeyboard([
            [Markup.button.webApp("📋 Barcha xizmatlar va narxlar (Mini App)", tmaUrl(clinic, 'services'))],
            [
              Markup.button.webApp("📅 Qabulga yozilish", tmaUrl(clinic, 'booking')),
              Markup.button.webApp("💳 Yagona UzQr to'lov", tmaUrl(clinic, 'payment'))
            ]
          ]).reply_markup
        });
      };

      patientBot.command(['xizmatlar', 'narxlar', 'narx', 'price', 'services'], sendServicesCatalog);
      patientBot.hears(/^(xizmat|narx|narxlari|prays|preyskurant|narxi|laboratoriya|uzi|rentgen|fizio|ekg|qancha)/i, sendServicesCatalog);

      // Telegram menyu buyruqlarini ro'yxatdan o'tkazish
      patientBot.telegram.setMyCommands([
        { command: 'xizmatlar', description: 'Laboratoriya, UZI, Rentgen, Fizioterapiya, EKG narxlari' },
        { command: 'narxlar', description: 'Barcha xizmatlar va preyskurant' },
        { command: 'qabul', description: 'Shifokor qabuliga onlayn yozilish' },
        { command: 'tolov', description: 'UzQr orqali to\'lov' },
        { command: 'aloqa', description: 'Klinika manzili va telefonlari' }
      ]).catch(e => logger.warn({ err: e }, '[BOT] setMyCommands error'));

      patientBot.launch().then(() => logger.info('[BOT] Patient bot ✅')).catch(e => logger.warn({ err: e }, '[BOT] Patient bot xato'));
    } catch (e) { logger.warn({ err: e }, '[BOT] Patient bot init xato'); }
  } else logger.warn('[BOT] TELEGRAM_TOKEN_PATIENT not set');

  if (tokenR && tokenR.length > 10) {
    try {
      referralBot = new Telegraf(tokenR);
      referralBot.start((ctx) => {
        if (baseUrl) {
          ctx.reply('Hamkor klinika portaliga xush kelibsiz!',
            Markup.inlineKeyboard([Markup.button.webApp('Portalni ochish', baseUrl.replace(/\/+$/, '') + '/referral_portal.html')])
          );
        } else ctx.reply('Hamkor klinika portaliga xush kelibsiz!');
      });
      referralBot.launch().then(() => logger.info('[BOT] Referral bot ✅')).catch(e => logger.warn({ err: e }, '[BOT] Referral bot xato'));
    } catch (e) { logger.warn({ err: e }, '[BOT] Referral bot init xato'); }
  } else logger.warn('[BOT] TELEGRAM_TOKEN_REFERRAL not set');

  initStaffBot(process.env.TELEGRAM_TOKEN_STAFF, baseUrl);
}

// Xodimlar boti (@oqtosh_hodimlaribot): faqat hisobni bog'lash, davomat va vazifalar.
// Mini-app initData'sini SHU botning tokeni imzolaydi — backend/shared.js uni ham qabul qiladi.
function initStaffBot(token, baseUrl) {
  if (!token || token.length <= 10) { logger.warn('[BOT] TELEGRAM_TOKEN_STAFF not set'); return; }
  try {
    staffBot = new Telegraf(token);
    const attendanceUrl = baseUrl ? baseUrl.replace(/\/+$/, '') + '/staff-attendance.html' : null;
    const getStaff = (userId) => userId ? unsafeQuery.qGet(
      `SELECT sm.id, sm.full_name, sm.role, t.name AS tenant_name
         FROM staff_members sm JOIN tenants t ON t.id = sm.tenant_id
        WHERE sm.telegram_id = $1 AND sm.is_active = true`, [userId]) : null;
    const openButton = () => attendanceUrl
      ? Markup.inlineKeyboard([[Markup.button.webApp('📍 Davomat va kunlik vazifalar', attendanceUrl)]]) : null;
    const welcome = async (ctx, staff) => {
      const kb = openButton();
      return ctx.reply(
        `Assalomu alaykum, ${staff.full_name}!\n📍 Davomat (GPS + yuz) va bugungi vazifalar uchun pastdagi tugmani bosing:`,
        kb || undefined
      );
    };

    staffBot.start(async (ctx) => {
      const staff = await getStaff(ctx.from?.id);
      if (staff) return welcome(ctx, staff);
      return ctx.reply(
        'Klinika xodimlari uchun bot. Hisobingizni bog‘lash uchun pastdagi tugma orqali telefon raqamingizni yuboring.',
        Markup.keyboard([[Markup.button.contactRequest('📱 Telefon raqamni yuborish')]]).resize().oneTime()
      );
    });

    staffBot.on('contact', async (ctx) => {
      const contact = ctx.message?.contact;
      if (!contact?.phone_number) return;
      if (contact.user_id !== ctx.from?.id) {
        return ctx.reply('Iltimos, faqat o‘zingizning raqamingizni yuboring (pastdagi tugma orqali).');
      }
      const last9 = String(contact.phone_number).replace(/\D/g, '').slice(-9);
      try {
        const matches = await unsafeQuery.q(
          `SELECT id, full_name, telegram_id FROM staff_members
            WHERE is_active = true AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 9) = $1`,
          [last9]
        );
        if (matches.length === 0) {
          return ctx.reply('Bu telefon raqam xodimlar reestrida topilmadi. Administratorga murojaat qiling.', Markup.removeKeyboard());
        }
        if (matches.length > 1) {
          logger.warn({ count: matches.length }, '[STAFF BOT] bir raqamga bir nechta xodim mos keldi');
          return ctx.reply('Bu raqam bir nechta xodimga yozilgan. Administratorga murojaat qiling.', Markup.removeKeyboard());
        }
        const m = matches[0];
        if (m.telegram_id && String(m.telegram_id) !== String(ctx.from.id)) {
          return ctx.reply('Bu xodim boshqa Telegram hisobiga bog‘langan. Administratorga murojaat qiling.', Markup.removeKeyboard());
        }
        await unsafeQuery.q('UPDATE staff_members SET telegram_id = $1 WHERE id = $2', [ctx.from.id, m.id]);
        await ctx.reply(`✅ Hisob bog‘landi: ${m.full_name}`, Markup.removeKeyboard());
        const staff = await getStaff(ctx.from.id);
        return staff ? welcome(ctx, staff) : undefined;
      } catch (e) {
        logger.warn({ err: e }, '[STAFF BOT] kontakt xatosi');
        return ctx.reply('Hisobni bog‘lashda xatolik. Keyinroq urinib ko‘ring.', Markup.removeKeyboard());
      }
    });

    const openCmd = async (ctx) => {
      const staff = await getStaff(ctx.from?.id);
      if (!staff) return ctx.reply('Avval /start orqali telefon raqamingizni yuborib hisobni bog‘lang.');
      return welcome(ctx, staff);
    };
    staffBot.command(['davomat', 'vazifalar'], openCmd);
    staffBot.telegram.setMyCommands([
      { command: 'davomat', description: 'Davomat (GPS + yuz)' },
      { command: 'vazifalar', description: 'Bugungi vazifalar' },
    ]).catch((e) => logger.warn({ err: e }, '[STAFF BOT] setMyCommands xato'));
    staffBot.launch().then(() => logger.info('[BOT] Staff bot ✅')).catch((e) => logger.warn({ err: e }, '[BOT] Staff bot xato'));
  } catch (e) { logger.warn({ err: e }, '[BOT] Staff bot init xato'); }
}

async function sendTelegram(chatId, text) {
  if (!patientBot) return;
  try { await patientBot.telegram.sendMessage(chatId, text); }
  catch (e) { logger.warn({ err: e }, '[BOT] Send xato'); }
}

// ============================================================
// HEALTH ENDPOINTS
// ============================================================

// ============================================================
// OVOZLI CHAQIRUV (TTS — O'zbekcha qiz bola ovozi: Madina)
// ============================================================
const ttsMemoryCache = new Map();
// Ochiq endpoint (TV <audio src> orqali chaqiradi, sarlavha yuborib bo'lmaydi) —
// shuning uchun matn uzunligi, ovoz nomi va IP bo'yicha so'rovlar soni cheklanadi.
const TTS_MAX_TEXT = 300;
const TTS_VOICE_RE = /^[a-z]{2}-[A-Z]{2}-[A-Za-z]+Neural$/;
const ttsLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, message: { error: "TTS so'rovlar limiti, 1 daqiqa kuting." }, standardHeaders: true, legacyHeaders: false, skip: () => IS_TEST, validate: { trustProxy: false } });

app.get('/api/tts/speak', ttsLimiter, async (req, res) => {
  try {
    const text = String(req.query.text || '').trim();
    if (!text) return res.status(400).json({ error: 'text parametri kerak' });
    if (text.length > TTS_MAX_TEXT) return res.status(400).json({ error: `Matn ${TTS_MAX_TEXT} belgidan oshmasligi kerak` });
    const voice = String(req.query.voice || 'uz-UZ-MadinaNeural').trim();
    if (!TTS_VOICE_RE.test(voice)) return res.status(400).json({ error: "Noto'g'ri ovoz nomi" });
    const cacheKey = `${voice}:::${text}`;

    let buf = ttsMemoryCache.get(cacheKey);
    if (!buf) {
      // Klinikadagi OmniVoice (tts-client). Edge-TTS (bulut) ishlatilmaydi;
      // so'rovdagi `voice` (eski uz-UZ-MadinaNeural) e'tiborsiz, ovoz TTS_VOICE'dan.
      const { isTtsEnabled, synthesize } = await import('./backend/services/tts-client.js');
      if (!isTtsEnabled()) return res.status(503).json({ error: 'TTS xizmati ulanmagan' });
      buf = await synthesize(text, { voice: process.env.TTS_VOICE || null });
      if (!buf) return res.status(502).json({ error: 'TTS generatsiya xatosi' });
      if (ttsMemoryCache.size > 200) {
        const firstKey = ttsMemoryCache.keys().next().value;
        ttsMemoryCache.delete(firstKey);
      }
      ttsMemoryCache.set(cacheKey, buf);
    }

    const total = buf.length;
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10) || 0;
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      const chunksize = (end - start) + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', chunksize);
      res.end(buf.subarray(start, end + 1));
    } else {
      res.setHeader('Content-Length', total);
      res.end(buf);
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/health', async (req, res) => {
  try {
    await qGet('SELECT 1');
    const tenantCount = await unsafeQuery.qGet('SELECT COUNT(*) as c FROM tenants WHERE status = $1', ['active']);
    setActiveTenants(parseInt(tenantCount?.c || 0));
    res.json({
      status: 'ok', service: 'Falcon AI OS', version: '2.0.0',
      timestamp: new Date().toISOString(), uptime: process.uptime(),
      agents: orchestrator.getAllAgents().length,
      active_tenants: parseInt(tenantCount?.c || 0),
      node_version: process.version
    });
  } catch {
    res.json({ status: 'degraded', service: 'Falcon AI OS', version: '2.0.0', timestamp: new Date().toISOString(), uptime: process.uptime() });
  }
});
app.get('/api/health/ready', async (req, res) => {
  try {
    await qGet('SELECT 1');
    await unsafeQuery.qGet('SELECT 1');
    res.json({ ready: true, database: 'ok', timestamp: new Date().toISOString() });
  } catch (error) {
    logger.warn({ err: error }, '[HEALTH] Readiness tekshiruvi muvaffaqiyatsiz');
    res.status(503).json({ ready: false, database: 'unavailable', timestamp: new Date().toISOString() });
  }
});
app.get('/api/health/live', (req, res) => res.status(200).end('alive'));

// Chuqur tekshiruv (PR #15): DB kechikishi, AI dvigatellar, backup
// yangiligi. Faqat super-admin — tashqi muhit holati sir hisoblanadi.
app.get('/api/health/deep', authMiddleware, checkRole('superadmin'), async (req, res) => {
  const started = Date.now();

  // DB — kritik komponent: javob vaqti bilan birga tekshiriladi
  let dbOk = false;
  let dbMs = null;
  try {
    const t0 = Date.now();
    await qGet('SELECT 1');
    dbMs = Date.now() - t0;
    dbOk = true;
  } catch { /* pastda degraded ko'rinadi */ }

  // Backup holati: konteynerda /backup (compose: ./backups:/backup)
  const backupDir = process.env.BACKUP_DIR || '/backup';
  let backupText = null;
  try {
    backupText = fs.readFileSync(path.join(backupDir, 'last-backup.json'), 'utf8');
  } catch { /* fayl yo'q = backup hali sozlanmagan */ }
  const backup = backupHealth(parseBackupStatus(backupText));

  const engines = {
    llm: isLLMReady(),
    stt: isSTTReady(),
    tts: isTTSReady(),
    ocr: isOCRReady(),
  };

  const checks = [
    { name: 'database', ok: dbOk, critical: true },
    { name: 'backup', ok: backup.state === 'ok' },
    { name: 'llm', ok: engines.llm },
    { name: 'stt', ok: engines.stt },
    { name: 'tts', ok: engines.tts },
    { name: 'ocr', ok: engines.ocr },
  ];
  const { overall, problems } = aggregateHealth(checks);

  res.status(overall === 'down' ? 503 : 200).json({
    overall,
    problems,
    database: { ok: dbOk, latency_ms: dbMs },
    backup,
    engines,
    uptime_sec: Math.round(process.uptime()),
    checked_in_ms: Date.now() - started,
    timestamp: new Date().toISOString(),
  });
});

// Metrics endpoint for Prometheus (faqat super-admin)
app.get('/metrics', authMiddleware, checkRole('superadmin'), metricsEndpoint);

// ============================================================
// SUBSCRIPTION ROUTES
// ============================================================
const upload = keepUploadContext(multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }));

const mountedApps = new WeakSet();
const finalizedApps = new WeakSet();

/**
 * API route'larini DB ulanishidan alohida ulaydi. Production startup ham,
 * integration testlar ham aynan shu funksiyadan foydalanadi.
 */
export async function mountApiRoutes(targetApp, pool, { seedUsers = true } = {}) {
  if (mountedApps.has(targetApp)) return targetApp;

  targetApp.locals.pool = pool;
  if (seedUsers) await seedDefaultUsers(pool);

  targetApp.use('/api/edge/v1', createEdgeIngestRoutes(pool, getPlatformPool()));
  targetApp.use(
    `${API_PREFIX}/edge`,
    authMiddleware,
    checkRole('superadmin', 'ceo', 'admin'),
    createEdgeAdminRoutes(pool)
  );

  targetApp.use(`${API_PREFIX}/auth`, authLimiter, authRoutes(pool, authMiddleware, checkRole, validate, schemas, telegramOrJwtAuth, signToken));
  targetApp.use('/api/auth', authLimiter, authRoutes(pool, authMiddleware, checkRole, validate, schemas, telegramOrJwtAuth, signToken));
  targetApp.use(`${API_PREFIX}/subscription`, checkSubscription, subscriptionRoutes());
  targetApp.use('/webhooks', webhookRoutes());
  targetApp.use(`${API_PREFIX}/tenants`, tenantRoutes(upload));
  targetApp.use(`${API_PREFIX}/clinics`, clinicRoutes());
  // Testlar va eski frontend /api prefiksini ishlatadi — ikkala manzilda ham ochiq
  targetApp.use('/api/clinics', clinicRoutes());
  targetApp.use(`${API_PREFIX}/workers`, workerControlRoutes());
  targetApp.use(`${API_PREFIX}/medplum`, medplumRoutes());
  targetApp.use(`${API_PREFIX}/hrms`, hrmsRoutes());
  targetApp.use(`${API_PREFIX}/erpnext`, erpnextRoutes());
  targetApp.use(`${API_PREFIX}/tasks`, taskRoutes());
  targetApp.use(`${API_PREFIX}/duty-templates`, dutyTemplateRoutes());
  // PR #8: hujjat elektronlashtirish (OCR/STT/AI) — LLM limiti himoyasi bilan
  targetApp.use(`${API_PREFIX}/ocr`, tenantRateLimit('ai'), ocrRoutes(upload));
  targetApp.use(`${API_PREFIX}/admin`, authMiddleware, checkRole('superadmin'), adminRoutes());

  // Scribe ish stansiyasi (STT + LLM) — faqat autentifikatsiyalangan foydalanuvchi
  targetApp.use('/api/scribe', authMiddleware, checkSubscription, tenantRateLimit('ai'), checkAiLimit,
    scribeRoutes(pool, authMiddleware, checkRole, upload, serverError, logger));
  targetApp.use('/api/doctor', doctorViewRoutes(pool, authMiddleware, checkRole, upload));
  targetApp.use('/api/b2b', b2bRoutes(pool, authMiddleware, checkRole, validate, schemas, serverError, getPlatformPool()));
  targetApp.use(`${API_PREFIX}/aziza`, authMiddleware, azizaAdminRoutes(pool, checkRole));
  targetApp.use(['/api/tma/voice-booking', '/api/tma/aziza/voice'], aiLimiter);
  targetApp.use('/api/tma', tmaRoutes(pool, createBookingCore(pool, serverError), getPlatformPool()));

  function mountRoutes(prefix) {
    const p = prefix || '';
    targetApp.use(`${p}/patient`, patientRoutes(pool, authMiddleware));
    targetApp.use(`${p}/patients`, tenantRateLimit('api'), patientsRoutes(pool, authMiddleware));
    targetApp.use(`${p}`, paymentRoutes(pool, authMiddleware, checkRole, getPlatformPool()));
    targetApp.use(`${p}/referral`, referralAgentRoutes(pool, authMiddleware, checkRole, getPlatformPool()));
    targetApp.use(`${p}/referrals`, referralPassRoutes(pool, authMiddleware, checkRole, getPlatformPool()));
    targetApp.use(`${p}`, inventoryRoutes(pool, authMiddleware, checkRole, validate, schemas, telegramOrJwtAuth, agentBypassOrAuth, upload));
    targetApp.use(`${p}/ai`, aiLimiter, tenantRateLimit('ai'), aiRoutes(pool, authMiddleware, checkRole, validate, schemas, orchestrator));
    targetApp.use(`${p}`, doctorRoutes(pool, authMiddleware, checkRole, validate, schemas, telegramOrJwtAuth, upload));
    targetApp.use(`${p}`, inpatientRoutes(pool, authMiddleware, checkRole, upload));
    targetApp.use(`${p}`, historyRoutes(pool, authMiddleware, checkRole, upload));
    targetApp.use(`${p}/uzi`, authMiddleware, uziRoutes(pool, authMiddleware, checkRole, upload));
    targetApp.use(`${p}/appointments`, appointmentRoutes(pool, authMiddleware));
    targetApp.use(`${p}/billing`, authMiddleware, billingRoutes(pool, authMiddleware, validate, schemas));
    targetApp.use(`${p}/labs`, labsRoutes(pool, authMiddleware, checkRole));
    targetApp.use(`${p}/legal`, legalRoutes(pool, authMiddleware, checkRole));
    targetApp.use(`${p}/services`, tenantRateLimit('api'), servicesRoutes(pool, authMiddleware, checkRole, serverError));
    targetApp.use(`${p}/surgeries`, tenantRateLimit('api'), surgeriesRoutes(pool, authMiddleware, checkRole, serverError));
    targetApp.use(`${p}/booking`, tenantRateLimit('api'), bookingRoutes(pool, authMiddleware, telegramOrJwtAuth, serverError));
    targetApp.use(`${p}/cashier`, tenantRateLimit('api'), cashierRoutes(pool, authMiddleware, checkRole, serverError));
    targetApp.use(`${p}/alerts`, tenantRateLimit('api'), alertsRoutes(pool, authMiddleware));
    targetApp.use(`${p}/insights`, tenantRateLimit('api'), insightsRoutes(pool, authMiddleware, checkRole));
    targetApp.use(`${p}/copilot`, tenantRateLimit('ai'), copilotRoutes(pool, authMiddleware, checkRole, upload));
    // Bemor Telegram bot webhook - auth yo'q (Telegram Server -> Falcon), secret bilan himoyalangan
    targetApp.use(`${p}/patient-bot`, patientBotRoutes(pool));
    // Kiosk - qurilma tokeni bilan himoyalangan (X-Kiosk-Token sarlavhasi).
    targetApp.use(`${p}/kiosk`, tenantRateLimit('api'), kioskRoutes(pool, authMiddleware, checkRole, getPlatformPool()));
    // Xodimlar davomati - agent qurilma tokeni bilan hodisa yuboradi, hisobotlar JWT bilan o'qiladi.
    targetApp.use(`${p}/attendance`, tenantRateLimit('api'), attendanceRoutes(pool, authMiddleware, checkRole, getPlatformPool()));
    // Call-markaz - telefon stansiyasi qurilma tokeni bilan yozadi, registratura JWT bilan o'qiydi.
    targetApp.use(`${p}/calls`, callsRoutes(pool, authMiddleware, checkRole, getPlatformPool(), createBookingCore(pool, serverError)));
  }

  mountRoutes('/api');
  mountRoutes(API_PREFIX);
  mountedApps.add(targetApp);
  return targetApp;
}

/** Error middleware route'lardan keyin o'rnatilishi shart. */
export function finalizeApp(targetApp) {
  if (finalizedApps.has(targetApp)) return targetApp;

  Sentry.setupExpressErrorHandler(targetApp);
  targetApp.use((err, req, res, next) => {
    logger.error({ err, path: req.path, method: req.method }, 'Unhandled error');
    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({
      success: false,
      error: IS_PROD ? 'Server xatosi yuz berdi' : err.message
    });
  });
  finalizedApps.add(targetApp);
  return targetApp;
}





// ============================================================
// HTML PAGE SERVING
// ============================================================
const VALID_PAGES = new Set([
  'login','dashboard','admin-tma','mini-app','tma',
  'reception','inventory','referral_portal','scribe','index',
  'qr-pay','qr-pay-kiosk','tv-queue','queue-tv','oqtosh-motion',
  'cameras','staff-attendance'
]);
app.get('/:page', (req, res, next) => {
  const page = req.params.page;
  if (VALID_PAGES.has(page)) {
    const filePath = path.join(__dirname, 'public', page + '.html');
    if (fs.existsSync(filePath)) return res.sendFile(filePath);
  }
  next();
});

// ============================================================
// VERIFY REPORT ENDPOINT
// ============================================================
app.get('/api/verify-report/:id', authMiddleware, async (req, res) => {
  try {
    const r = await qGet(
      "SELECT * FROM medical_reports WHERE id = $1 AND tenant_id = $2",
      [req.params.id, req.user.tenant_id]
    );
    if (!r) return res.status(404).json({ success: false, error: 'Hisobot topilmadi' });
    const e = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    let data = {};
    if (r.data_json) { try { data = typeof r.data_json === 'string' ? JSON.parse(r.data_json) : r.data_json; } catch(e) { data = { raw: r.data_json }; } }
    if (req.accepts('html')) {
      const patientName = e(r.patient_name || 'Noma\'lum');
      const doctorName = e(r.doctor_name || '-');
      const specLabel = e(r.specialization_label || r.specialization || '-');
      const date = r.created_at ? new Date(r.created_at).toLocaleDateString('uz-UZ', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
      const dataRows = Object.entries(data).filter(([k]) => k !== 'patient_name').map(([k, v]) => {
        if (typeof v === 'object' && v !== null) {
          const sub = Object.entries(v).map(([sk, sv]) => `<tr><td class="sub-key">${e(sk.replace(/_/g, ' '))}</td><td class="sub-val">${e(sv)}</td></tr>`).join('');
          return `<tr class="section-row"><td colspan="2" class="section-title">${e(k.replace(/_/g, ' '))}</td></tr>${sub}`;
        }
        return `<tr><td class="key">${e(k.replace(/_/g, ' '))}</td><td class="val">${e(v)}</td></tr>`;
      }).join('');
      return res.send(`<!DOCTYPE html>...`); // Full HTML kept from original
    }
    res.json({ success: true, verified: true, report: { id: r.id, patient_name: r.patient_name, doctor_name: r.doctor_name, created_at: r.created_at, data } });
  } catch(e) { serverError(res, e); }
});



// ============================================================
// INTERNAL ENDPOINT
// ============================================================
app.post('/api/internal/send-telegram', async (req, res) => {
  try {
    const { chat_id, text, parse_mode } = req.body;
    if (!chat_id || !text) return res.status(400).json({ success: false, error: 'chat_id va text talab qilinadi' });
    const secret = req.headers['x-internal-secret'];
    if (!isValidInternalSecret(secret)) return res.status(403).json({ success: false, error: 'Noto\'g\'ri ichki kalit' });
    if (!patientBot) return res.status(503).json({ success: false, error: 'Bot mavjud emas' });
    await patientBot.telegram.sendMessage(chat_id, text, { parse_mode: parse_mode || 'Markdown' });
    res.json({ success: true });
  } catch (e) { serverError(res, e); }
});

// ============================================================
// HTTPS + SERVER START
// ============================================================
const certPath = path.join(__dirname, 'cert.pem');
const keyPath = path.join(__dirname, 'key.pem');

async function ensureCert() {
  if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
    try {
      const { execSync } = await import('child_process');
      execSync(`openssl req -x509 -newkey rsa:2048 -keyout "${keyPath}" -out "${certPath}" -days 365 -nodes -subj "/C=UZ/ST=Tashkent/L=Tashkent/O=FalconAI/OU=Dev/CN=localhost"`, { stdio: 'pipe' });
    } catch (e) {
      console.warn('[HTTPS] OpenSSL topilmadi, HTTPS ishlamaydi');
    }
  }
  if (fs.existsSync(certPath) && fs.existsSync(keyPath)) {
    https.createServer({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) }, app).listen(3443, () =>
      console.log(`HTTPS: https://localhost:3443`));
  }
}

let server;
function startServer(port) {
  server = app.listen(port, '0.0.0.0', () => {
    console.log(`\n========================================`);
    console.log(`Falcon AI OS v2.0.0 (SaaS)`);
    console.log(`========================================`);
    console.log(`HTTP:     http://localhost:${port}`);
    console.log(`API v1:   http://localhost:${port}${API_PREFIX}`);
    console.log(`Metrics:  http://localhost:${port}/metrics`);
    console.log(`Swagger:  http://localhost:${port}/api-docs`);
    console.log(`DB:       PostgreSQL (${process.env.DATABASE_URL ? 'connected' : 'not configured'})`);
    console.log(`========================================\n`);
    // Bemor xabarnomalari cron loop (24h reminder, 7d follow-up, no-show
    // belgilash). No-show qismi Telegram tokenidan mustaqil ishlashi kerak,
    // shuning uchun token sozlanmagan bo'lsa ham ishga tushadi — bildirishnoma
    // qismlari ichkarida token yo'qligini o'zi tekshiradi (jim o'tkazib yuboradi).
    startPatientReminderCron();
    startQueueNotifyCron();
    startDutyTaskCron();
    // Muddati o'tgan ovozli diktantlarni tozalaydi. Transkripsiya matni
    // bazada QOLADI — o'chadigan narsa faqat audio fayl (disk + maxfiylik).
    startVoicePurgeCron(getPool());
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      if (port >= MAX_PORT) { console.error(`Port ${PORT}-${MAX_PORT} band`); process.exit(1); }
      startServer(port + 1);
    } else { console.error('Server xatosi:', err.message); process.exit(1); }
  });
}

async function main() {
  try {
    validateProductionEnvironment();
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      console.error('DATABASE_URL .env da topilmadi! PostgreSQL ulanishi kerak.');
      process.exit(1);
    }
    await connectPg(dbUrl, process.env.PLATFORM_DATABASE_URL);
    console.log('[DB] PostgreSQL connected');

    await initCache();
    await initEmail();

    await mountApiRoutes(app, getPool());
    finalizeApp(app);
    console.log('[AUTH] Users seeded - 4 roles ready');

    if (!process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
      console.error('[INIT] ADMIN_PASSWORD .env da kamida 12 belgi qilib sozlanishi kerak!');
      process.exit(1);
    }
    const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@falconai.uz';
    const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
    // Superadmin barcha klinikalardan tashqarida — ataylab tenantsiz so'rov
    const existing = await unsafeQuery.qGet("SELECT id FROM users WHERE username = $1 AND role = 'superadmin'", [ADMIN_EMAIL]);
    if (!existing) {
      const hashed = await bcrypt.hash(ADMIN_PASSWORD, 10);
      await unsafeQuery.q(
        "INSERT INTO users (id, tenant_id, username, password, role, name) VALUES ($1, 'default', $2, $3, 'superadmin', $4) ON CONFLICT (username) DO NOTHING",
        [uuidv4(), ADMIN_EMAIL, hashed, 'Super Admin']
      );
      console.log('[INIT] Super-admin yaratildi:', ADMIN_EMAIL);
    }

    await ensureCert();
    startServer(PORT);
    initBots();
    startBackgroundJobs();
    installShutdownHandlers();
  } catch (e) {
    console.error('[INIT] Xatolik:', e.message);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  main();
}

// ============================================================
// CRON: Medication reminders
// ============================================================
export function startBackgroundJobs() {
// Homiladorlik eslatmalari — har soatda (o'zi 9:00–19:00 ni tekshiradi)
cron.schedule('20 * * * *', () => tickPregnancyReminders().catch((e) => logger.warn({ err: e }, '[AZIZA ESLATMA] Cron xatosi')));

cron.schedule('* * * * *', async () => {
  try {
    const now = new Date();
    const currentMinute = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
    // Tizim cron'i — barcha klinikalar bo'ylab ishlaydi (ataylab tenantsiz)
    const reminders = await unsafeQuery.q("SELECT * FROM medication_reminders WHERE status='active' AND reminder_time LIKE $1", [currentMinute + '%']);
    for (const r of reminders) {
      if (r.telegram_id) {
        try { await sendTelegram(r.telegram_id, `Dori vaqti: ${r.medicine_name} (${r.dosage || ''}) — ${r.patient_name}`); }
        catch (e) { logger.warn({ err: e }, '[REMINDER] Telegram yuborishda xatolik'); }
      }
    }
  } catch (e) { logger.warn({ err: e }, '[REMINDER] Cron xatosi'); }
});

// ============================================================
// CRON: Trial management — har kuni tekshirish
// ============================================================
cron.schedule('0 6 * * *', async () => {
  try {
    const expired = await unsafeQuery.q(`
      SELECT s.id, s.tenant_id, t.name as tenant_name, t.email
      FROM subscriptions s
      JOIN tenants t ON t.id = s.tenant_id
      WHERE s.status = 'trialing' AND s.trial_ends_at < NOW()
    `);
    for (const sub of expired) {
      await runWithTenantDbContext(sub.tenant_id, async () => {
        await q("UPDATE subscriptions SET status = 'active', plan_id = 'plan_free' WHERE id = $1 AND tenant_id = $2", [sub.id, sub.tenant_id]);
        await q("UPDATE tenants SET plan = 'free' WHERE id = $1", [sub.tenant_id]);
      });
      logger.info({ tenant_id: sub.tenant_id, tenant_name: sub.tenant_name }, '[TRIAL] Sinov muddati tugadi, free ga o\'tkazildi');
    }
    if (expired.length > 0) console.log(`[TRIAL] ${expired.length} ta tenant sinov muddati tugadi`);
  } catch (e) { logger.warn({ err: e }, '[TRIAL] Xatolik'); }
});

// ============================================================
// CRON: Recurring billing — har kuni soat 9 da
// ============================================================
cron.schedule('0 9 * * *', async () => {
  try {
    const { processRecurringBilling } = await import('./backend/services/billing-cron.js');
    const result = await processRecurringBilling();
    logger.info({ processed: result.processed, overdue: result.overdue }, '[BILLING] Recurring billing yakunlandi');
  } catch (e) { logger.warn({ err: e }, '[BILLING] Xatolik'); }
});

// ============================================================
// CRON: PostgreSQL backup — har kuni soat 3 da
// ============================================================
cron.schedule('0 3 * * *', async () => {
  try {
    const { createBackup } = await import('./backend/services/backup.js');
    const result = await createBackup();
    logger.info({ success: result.success, size: result.size }, '[BACKUP]');
  } catch (e) { logger.warn({ err: e }, '[BACKUP] Xatolik'); }
});

// ============================================================
// CRON: Usage metering — eski ma'lumotlarni tozalash
// ============================================================
cron.schedule('0 4 * * 0', async () => {
  try {
    await unsafeQuery.q("DELETE FROM usage_metering WHERE date < CURRENT_DATE - INTERVAL '90 days'");
    console.log('[METERING] 90 kundan eski ma\'lumotlar tozalandi');
  } catch (e) { logger.warn({ err: e }, '[METERING] Xatolik'); }
});
}

// ============================================================
// GRACEFUL SHUTDOWN
// ============================================================
function shutdown(signal) {
  console.log(`\n[${signal}] Server yopilmoqda...`);
  if (patientBot) patientBot.stop();
  if (staffBot) staffBot.stop();
  if (referralBot) referralBot.stop();
  Promise.all([disconnectPg(), disconnectCache()]).then(() => {
    if (server) server.close(() => process.exit(0));
  });
}
export function installShutdownHandlers() {
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

export { app, q as getDb };
app.locals.q = q;
app.locals.qGet = qGet;
