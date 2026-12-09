import {
  FEEDBACK_KINDS, FEEDBACK_SCREENSHOT_BYTES, feedbackDigest, parseTicketReport, redactFeedbackText, sanitizeFeedbackUrl,
} from '../../src/modules/product/pomeloTicket';

const feedbackForm = {
  FEEDBACK_KINDS, FEEDBACK_SCREENSHOT_BYTES, feedbackDigest, parseTicketReport, redactFeedbackText, sanitizeFeedbackUrl,
};

declare global {
  interface Window {
    ErpFeedbackForm: typeof feedbackForm;
  }
}
window.ErpFeedbackForm = feedbackForm;
