import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

// Root HTML for the web build. The default is lang="en", which made Chrome / Samsung Internet on Android
// treat the Hebrew app as English and auto-translate it (garbled words, added niqqud, lost spaces).
// Declaring Hebrew + RTL here (before any JS runs) and opting out of translation prevents that.
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="he" dir="rtl" translate="no" className="notranslate">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <meta name="google" content="notranslate" />
        <meta httpEquiv="Content-Language" content="he" />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
