import jwt from "jsonwebtoken";

const buildSignature = ({ sdkKey, sdkSecret, meetingNumber, role }) => {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + 60 * 60;
  const tokenExp = exp;

  return jwt.sign(
    {
      sdkKey,
      mn: meetingNumber,
      role,
      iat,
      exp,
      appKey: sdkKey,
      tokenExp,
    },
    sdkSecret,
    { algorithm: "HS256" },
  );
};

const getMeetingSdkCredentials = () => {
  const sdkKey = process.env.ZOOM_MEETING_SDK_KEY;
  const sdkSecret = process.env.ZOOM_MEETING_SDK_SECRET;

  if (!sdkKey || !sdkSecret) {
    throw new Error("ZOOM_MEETING_SDK_KEY and ZOOM_MEETING_SDK_SECRET are required in .env");
  }

  return { sdkKey, sdkSecret };
};

const getZoomAccessToken = async () => {
  const accountId = process.env.ZOOM_S2S_ACCOUNT_ID || process.env.ZOOM_ACCOUNT_ID;
  const clientId = process.env.ZOOM_S2S_CLIENT_ID || process.env.ZOOM_CLIENT_ID;
  const clientSecret = process.env.ZOOM_S2S_CLIENT_SECRET || process.env.ZOOM_CLIENT_SECRET;

  if (!accountId || !clientId || !clientSecret) {
    throw new Error("S2S OAuth env vars missing for meeting create");
  }

  const basicToken = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenUrl = `https://zoom.us/oauth/token?grant_type=account_credentials&account_id=${encodeURIComponent(
    accountId,
  )}`;

  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicToken}`,
    },
  });

  const data = await response.json();
  if (!response.ok || !data.access_token) {
    throw new Error(data.reason || data.message || "Failed to get Zoom OAuth access token");
  }

  return data.access_token;
};

const meetingSettingsJbH = {
  join_before_host: true,
  waiting_room: false,
};

const patchMeetingSettings = async ({ accessToken, meetingId }) => {
  const response = await fetch(`https://api.zoom.us/v2/meetings/${meetingId}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      settings: meetingSettingsJbH,
    }),
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(
      errBody.message || errBody.reason || `PATCH meeting failed (${response.status})`,
    );
  }
};

const createZoomInstantMeeting = async ({ accessToken, hostIdentifier }) => {
  const userId = encodeURIComponent(hostIdentifier);
  const response = await fetch(`https://api.zoom.us/v2/users/${userId}/meetings`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      topic: "PKLateform Call",
      type: 1,
      settings: meetingSettingsJbH,
    }),
  });

  const data = await response.json();
  if (!response.ok || !data.id) {
    throw new Error(
      data.message || data.reason || JSON.stringify(data) || "Failed to create Zoom meeting",
    );
  }

  const meetingId = String(data.id);
  try {
    await patchMeetingSettings({ accessToken, meetingId });
  } catch (patchError) {
    const patchMessage = patchError instanceof Error ? patchError.message : "PATCH failed";
    console.warn("[createMeeting] PATCH join_before_host:", patchMessage);
  }

  return {
    meetingNumber: meetingId,
    passcode: data.password || "",
  };
};

/**
 * Prefer creating a new instant meeting via Zoom API with join_before_host so app users
 * are never stuck on "waiting for host" (PMI often has JbH off). Falls back to env PMI
 * if S2S/API fails. S2S app needs meeting write scopes; use a dedicated S2S app if needed.
 */
export const createMeeting = async (_req, res) => {
  try {
    const accessToken = await getZoomAccessToken();
    const hostIdentifier = process.env.ZOOM_HOST_USER_ID || process.env.ZOOM_HOST_EMAIL || "me";
    const meeting = await createZoomInstantMeeting({ accessToken, hostIdentifier });
    return res.status(200).json({ ...meeting, source: "api" });
  } catch (error) {
    const apiError = error instanceof Error ? error.message : "Zoom API error";
    console.error("[createMeeting] API failed, PMI fallback:", apiError);

    const meetingNumber = process.env.ZOOM_DEFAULT_MEETING_NUMBER;
    const passcode = process.env.ZOOM_DEFAULT_MEETING_PASSCODE || "";

    if (!meetingNumber) {
      return res.status(502).json({
        message:
          "Zoom Server-to-Server OAuth failed (Meeting SDK credentials cannot create meetings). Create a separate S2S OAuth app with meeting scopes, or set ZOOM_DEFAULT_MEETING_NUMBER + enable Join before host on that PMI in zoom.us.",
        apiError,
      });
    }

    return res.status(200).json({
      meetingNumber,
      passcode,
      source: "env",
      apiError,
      warning:
        "Using PMI from .env — you will see “waiting for host” until Join before host is ON for this Personal Meeting Room in Zoom Settings, or until Zoom API create works.",
    });
  }
};

export const generateMeetingSignature = async (req, res) => {
  try {
    const { meetingNumber, role = 0, userName } = req.body;

    if (!meetingNumber) {
      return res.status(400).json({ message: "meetingNumber is required" });
    }

    const { sdkKey, sdkSecret } = getMeetingSdkCredentials();

    const meetingRole = typeof role === "number" ? role : 0;
    const normalizedMeetingNumber = String(meetingNumber).replace(/\D/g, "");

    const signature = buildSignature({
      sdkKey,
      sdkSecret,
      meetingNumber: normalizedMeetingNumber,
      role: meetingRole,
    });

    return res.status(200).json({
      signature,
      sdkKey,
      meetingNumber: normalizedMeetingNumber,
      userName: userName || "Muhammad from PKLateform",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate signature";
    return res.status(500).json({ message });
  }
};
