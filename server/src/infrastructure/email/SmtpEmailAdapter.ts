import crypto from 'node:crypto';
import { google } from 'googleapis';
import nodemailer, { type Transporter } from 'nodemailer';
import { type EmailMessage, type IEmailAdapter, type ILogger } from '../../domain/repositories.js';
import { type AppConfig } from '../env.js';

export class MockEmailAdapter implements IEmailAdapter {
  private readonly logger: ILogger;
  public readonly sentMessages: Array<EmailMessage & { messageId: string; sentAt: string }> = [];
  public simulateTransientFailures = 0;

  constructor(logger: ILogger) {
    this.logger = logger;
  }

  async send(message: EmailMessage): Promise<{ messageId: string }> {
    if (this.simulateTransientFailures > 0) {
      this.simulateTransientFailures -= 1;
      throw new Error('Simulated SMTP transient gateway timeout');
    }
    const messageId = `msg_${crypto.randomUUID().slice(0, 12)}`;
    this.sentMessages.push({
      ...message,
      messageId,
      sentAt: new Date().toISOString(),
    });
    this.logger.info('MockEmailAdapter dispatched notification', {
      messageId,
      to: message.to,
      idempotencyKey: message.idempotencyKey,
    });
    return { messageId };
  }
}

export class SmtpEmailAdapter implements IEmailAdapter {
  private readonly transporter: Transporter;
  private readonly fromAddress: string;
  private readonly logger: ILogger;

  constructor(
    options: {
      host: string;
      port: number;
      secure: boolean;
      user?: string;
      pass?: string;
      from: string;
    },
    logger: ILogger
  ) {
    this.fromAddress = options.from;
    this.logger = logger;
    this.transporter = nodemailer.createTransport({
      host: options.host,
      port: options.port,
      secure: options.secure,
      auth: options.user && options.pass ? { user: options.user, pass: options.pass } : undefined,
    });
  }

  async send(message: EmailMessage): Promise<{ messageId: string }> {
    const info = await this.transporter.sendMail({
      from: this.fromAddress,
      to: message.to,
      subject: message.subject,
      text: message.text,
      headers: {
        'X-Idempotency-Key': message.idempotencyKey,
      },
    });
    const messageId = info.messageId || `smtp_${crypto.randomUUID().slice(0, 12)}`;
    this.logger.info('SmtpEmailAdapter dispatched notification', {
      messageId,
      to: message.to,
      idempotencyKey: message.idempotencyKey,
    });
    return { messageId };
  }
}

export class GmailOAuth2EmailAdapter implements IEmailAdapter {
  private readonly oauth2Client;
  private readonly options: {
    user: string;
    clientId: string;
    clientSecret: string;
    refreshToken: string;
  };
  private readonly logger: ILogger;

  constructor(
    options: {
      user: string;
      clientId: string;
      clientSecret: string;
      redirectUri: string;
      refreshToken: string;
    },
    logger: ILogger
  ) {
    this.options = {
      user: options.user,
      clientId: options.clientId,
      clientSecret: options.clientSecret,
      refreshToken: options.refreshToken,
    };
    this.logger = logger;
    this.oauth2Client = new google.auth.OAuth2(
      options.clientId,
      options.clientSecret,
      options.redirectUri
    );
    this.oauth2Client.setCredentials({ refresh_token: options.refreshToken });
  }

  async send(message: EmailMessage): Promise<{ messageId: string }> {
    const { token: accessToken } = await this.oauth2Client.getAccessToken();
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        type: 'OAuth2',
        user: this.options.user,
        clientId: this.options.clientId,
        clientSecret: this.options.clientSecret,
        refreshToken: this.options.refreshToken,
        accessToken: accessToken || undefined,
      },
    });

    const info = await transporter.sendMail({
      from: this.options.user,
      to: message.to,
      subject: message.subject,
      text: message.text,
      headers: {
        'X-Idempotency-Key': message.idempotencyKey,
      },
    });
    const messageId = info.messageId || `gmail_${crypto.randomUUID().slice(0, 12)}`;
    this.logger.info('GmailOAuth2EmailAdapter dispatched notification', {
      messageId,
      to: message.to,
      idempotencyKey: message.idempotencyKey,
    });
    return { messageId };
  }
}

/**
 * Factory Method Pattern (Page 26): selects provider adapter from runtime config.
 */
export class NotificationAdapterFactory {
  static create(config: AppConfig, logger: ILogger): IEmailAdapter {
    if (config.emailProvider === 'gmail_oauth2') {
      const { clientId, clientSecret, redirectUri, refreshToken, user } = config.gmail;
      if (clientId && clientSecret && redirectUri && refreshToken && user) {
        logger.info('Initializing GmailOAuth2EmailAdapter', { user });
        return new GmailOAuth2EmailAdapter(
          { clientId, clientSecret, redirectUri, refreshToken, user },
          logger
        );
      }
      logger.warn(
        'EMAIL_PROVIDER=gmail_oauth2 selected, but GOOGLE_REFRESH_TOKEN or credentials are missing. Falling back to MockEmailAdapter until /auth/google is completed.'
      );
      return new MockEmailAdapter(logger);
    }

    if (config.emailProvider === 'smtp' && config.smtp.host) {
      logger.info('Initializing SmtpEmailAdapter', { host: config.smtp.host, port: config.smtp.port });
      return new SmtpEmailAdapter(
        {
          host: config.smtp.host,
          port: config.smtp.port,
          secure: config.smtp.port === 465,
          user: config.smtp.user,
          pass: config.smtp.password,
          from: config.smtp.from,
        },
        logger
      );
    }

    return new MockEmailAdapter(logger);
  }
}
