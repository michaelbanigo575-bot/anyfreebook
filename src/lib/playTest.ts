// Google Play closed-test links. Fill these in once the Google Group and the test track exist.
// While they are empty the banner stays hidden and the /join-test page says the test opens soon.
export const PLAY_TEST = {
  /** Google Group testers join first (https://groups.google.com/g/...) */
  groupUrl: 'https://groups.google.com/g/anyfreebook-testers',
  /** Opt-in link from Play Console, Closed testing, Testers (https://play.google.com/apps/testing/com.anyfreebook.app) */
  optInUrl: 'https://play.google.com/apps/testing/com.anyfreebook.app',
  /** Play Store page, used after launch */
  storeUrl: 'https://play.google.com/store/apps/details?id=com.anyfreebook.app',
  feedbackEmail: 'privacy@anyfreebook.com',
};

export const PLAY_TEST_OPEN = Boolean(PLAY_TEST.groupUrl && PLAY_TEST.optInUrl);

/** Shows the one-time survey inside the installed Android app. Switch off after the 14-day test. */
export const PLAY_SURVEY_ON = true;
