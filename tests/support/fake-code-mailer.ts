import type {
  SecurityCodeMail,
  SecurityCodeMailer,
  SecurityCodeMailResult,
  ServiceMail,
  SignUpNoticeMail,
} from '@/modules/auth';

/**
 * CR-017 fake mail adapter for e-mailed codes (RULE-090). The only place a test can read a code (RULE-094): the
 * leak scan (TC-351) checks that the code appears nowhere else.
 */
export class FakeCodeMailer implements SecurityCodeMailer {
  readonly sent: SecurityCodeMail[] = [];
  /** Test switch: the next send fails as if Resend were down. */
  failNext = false;
  /** Test switch: every send fails until set back. */
  down = false;

  async sendSecurityCode(mail: SecurityCodeMail): Promise<SecurityCodeMailResult> {
    if (this.down || this.failNext) {
      this.failNext = false;
      return { ok: false };
    }
    this.sent.push(mail);
    return { ok: true, providerId: `fake-${this.sent.length}` };
  }

  /** CR-020 C2 (EC-170): "someone tried to sign up with your address". */
  readonly notices: SignUpNoticeMail[] = [];

  async sendSignUpNotice(mail: SignUpNoticeMail): Promise<SecurityCodeMailResult> {
    if (this.down) return { ok: false };
    this.notices.push(mail);
    return { ok: true, providerId: `fake-notice-${this.notices.length}` };
  }

  /** CR-020 C2b: invitations, "you no longer have access", alerts of a login without an account. */
  readonly service: ServiceMail[] = [];

  async sendServiceMail(mail: ServiceMail): Promise<SecurityCodeMailResult> {
    if (this.down) return { ok: false };
    this.service.push(mail);
    return { ok: true, providerId: `fake-service-${this.service.length}` };
  }

  /** The newest code e-mailed for a purpose. */
  last(purpose?: SecurityCodeMail['purpose']): string {
    const mail = [...this.sent].reverse().find((m) => !purpose || m.purpose === purpose);
    if (!mail) throw new Error(`no ${purpose ?? ''} code e-mailed`);
    return mail.code;
  }
}
