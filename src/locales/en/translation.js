const translation = {
  paymentCheck: {
    checking: { title: 'Checking your payment', text: 'Approve the request on your phone if you have not done so yet. Keep this page open.' },
    slow: { title: 'Payment pending', text: 'We have not received the confirmation yet. If you have paid, do not pay again: check again in a few minutes.' },
    sending: { title: 'Payment confirmed', text: 'Sending your order…' },
    sendError: { title: 'Payment confirmed', text: 'Your order could not be sent to us. Try again, without paying again.' },
    noDetails: { title: 'Payment confirmed', text: 'The delivery details are not on this device. If you paid from the app, go back to it. Otherwise, contact us with your order number.' },
    failed: { title: 'Payment not completed', text: 'The payment was declined or cancelled. If you were charged, contact us with your order number.' },
    unknown: { title: 'Order not found', text: 'No order matches this number.' },
    checkAgain: 'Check again',
    sendAgain: 'Resend my order',
    support: 'Contact support',
    home: 'Back to home',
    noGateway: 'Payment is temporarily unavailable. Please try again later.'
  },
  // Navigation
  "balance": "Balance",
  
  // Main sections
  "availablePackages": "Available Packages",
  "securePayment": "Secure payment via Mobile Money",
  "purchaseHistory": "Purchase History",
  "needHelp": "Need help buying your coins?",
  "watchVideo": "Watch this video",
  
  // Coin packages
  "coins": "coins",
  "bonus": "bonus",
  "buy": "Buy",
  "buyNow": "Buy Now",
  "popular": "POPULAR",
  "freeCoins": "free coins",
  "customPackage": "Custom Package",
  "enterAmount": "Enter amount",
  
  // Forms
  "tiktokCredentials": "TikTok Credentials",
  "username": "Username",
  "userId": "User ID",
  "enterUsername": "Enter your TikTok username",
  "enterUserId": "Enter your TikTok user ID",
  "usernameRequired": "Username is required",
  "userIdRequired": "User ID is required",
  "cancel": "Cancel",
  "continue": "Continue",
  "emailAddress": "Email Address",
  "enterEmail": "Enter your email address",
  "emailRequired": "Email is required",
  "invalidEmail": "Invalid email address",
  "proceedToPayment": "Proceed to Payment",
  "processing": "Processing...",
  
  // Payment
  "paymentError": "Payment Error",
  "close": "Close",
  
  // Purchase history
  "id": "ID",
  "amount": "Amount",
  "price": "Price",
  "date": "Date",
  "status": "Status",
  "pending": "Pending",
  "completed": "Completed",
  "failed": "Failed",
  "noPurchases": "No purchase history yet",
  
  // Payment success/failure
  "paymentSuccessful": "Payment Successful",
  "thankYou": "Thank you for your purchase!",
  "coinsAdded": "Your coins have been added to your TikTok account.",
  "successMessage": "If you entered your real TikTok account credentials, you will receive your coins within 10 minutes. If you do not receive your coins within this time, please contact our customer service on WhatsApp.",
  "contactSupport": "Contact Customer Support",
  "whatsappSupport": {
    "open": "Contact us on WhatsApp",
    "needHelp": "Need help?",
    "chooseService": "Choose customer support",
    "service": "Customer support {{number}}"
  },
  "transactionDetails": "Transaction Details",
  "orderNumber": "Order Number",
  "purchasedCoins": "Purchased Coins",
  "amountPaid": "Amount Paid",
  "openTikTok": "Open TikTok",
  "backToHome": "Back to Home",
  "paymentFailed": "Payment Failed",
  "sorryMessage": "Sorry, your payment could not be processed. Please check your information and try again.",
  "errorDetails": "Error Details",
  "defaultErrorMessage": "An error occurred while processing your payment.",
  "tryAgain": "Try Again",
  
  // Language
  "language": "Language",
  "english": "English",
  "french": "French",
  "mobileNavigation": "Services navigation",
  
  // Custom Package
  "customAmount": "Custom Amount",
  "minimumCoins": "Minimum 70 coins",
  "pricePerCoin": "Price per coin",
  "unitPrice": "Unit price",
  "totalToPay": "Total to pay",
  "coins": "coins",
  "enterCustomAmount": "Enter custom amount",
  "buyNow": "Buy now",
  
  // Purchase Instructions
  "purchaseInstructions": {
    "title": "Important Instructions",
    "subtitle": "Please read carefully before continuing",
    "credentialsTitle": "TikTok Credentials Required",
    "credentialsText": "Please make sure you have your correct TikTok credentials (username and password) to receive your coins.",
    "twoFactorTitle": "Two-Factor Authentication (2FA)",
    "twoFactorText": "If you have enabled two-factor authentication on your TikTok account, please disable it temporarily while receiving your coins.",
    "confirmText": "I confirm that I have read and understood the above instructions."
  },
  
  // TikTok Form
  "tiktokForm": {
    "title": "TikTok Account",
    "subtitle": "Enter your TikTok account details",
    "usernameLabel": "TikTok Username",
    "passwordLabel": "TikTok Password",
    "usernamePlaceholder": "Enter your TikTok username",
    "passwordPlaceholder": "Enter your password",
    "whatsappLabel": "WhatsApp Number",
    "whatsappPlaceholder": "Enter your WhatsApp number",
    "whatsappHint": "To contact you if needed",
    "nextButton": "Next"
  },
  
  // Email Form
  "emailForm": {
    "title": "Payment Confirmation",
    "subtitle": "One last step to complete your purchase",
    "emailLabel": "Email Address",
    "emailPlaceholder": "Enter your email address",
    "packageInfo": "You are purchasing {{amount}} TikTok Coins for {{price}} FCFA",
    "submitButton": "Proceed to Payment"
  },
  
  // Common
  "cancel": "Cancel",
  "continue": "Continue",
  "close": "Close",
  
  // Service tabs
  "services": {
    "coins": "TikTok Coins",
    "accounts": "Monetizable TikTok Accounts",
    "cards": "Virtual Cards",
    "efootball": "eFootball Coins",
    "coinsShort": "TikTok",
    "accountsShort": "Accounts",
    "cardsShort": "Cards",
    "efootballShort": "eFootball"
  },

  "efootball": {
    "title": "eFootball Coins",
    "description": "Enjoy the best rates to recharge your eFootball Coins now!",
    "availability": "Service available 24/7",
    "delivery": "Fast and secure delivery",
    "available": "Available",
    "packages": "packages",
    "quantity": "Quantity",
    "price": "Rate",
    "order": "Continue to payment",
    "catalogAriaLabel": "eFootball Coins rates",
    "orderAriaLabel": "Order {{coins}} eFootball Coins for {{platform}} at {{price}} F",
    "platforms": {
      "mobile": "iOS / Android",
      "steam": "Steam Accounts"
    },
    "serviceTitle": "Service available 24/7 • Fast and secure delivery",
    "paymentPath": "Select a package, enter your eFootball account information, then choose your payment method.",
    "successMessage": "Your eFootball payment was processed successfully. Your Coins order is being processed and PayOol may contact you on WhatsApp if needed.",
    "paymentConfirmation": "Your eFootball order is confirmed and will be processed using the account information provided.",
    "purchasedCoins": "eFootball Coins purchased",
    "form": {
      "title": "eFootball Account",
      "subtitle": "Enter the account information to recharge",
      "konamiIdLabel": "KONAMI ID / email",
      "konamiIdPlaceholder": "Enter your KONAMI ID or email",
      "konamiIdRequired": "KONAMI ID or email is required",
      "passwordLabel": "Password",
      "passwordPlaceholder": "Enter your password",
      "passwordRequired": "Password is required",
      "whatsappLabel": "WhatsApp number",
      "whatsappPlaceholder": "E.g. 658 314 543",
      "whatsappInvalid": "Enter a valid WhatsApp number (8 to 15 digits)",
      "countryCodeLabel": "Country calling code",
      "countryCodeDetecting": "Detecting your country calling code…",
      "countryCodeDetected": "Country calling code detected automatically"
    },
    "trust": {
      "reliable": {
        "title": "Reliable",
        "description": "100% secure transactions"
      },
      "fast": {
        "title": "Fast",
        "description": "Instant delivery"
      },
      "support": {
        "title": "Support",
        "description": "Dedicated assistance"
      },
      "prices": {
        "title": "Best prices",
        "description": "Competitive rates"
      }
    }
  },

  // Virtual cards
  "virtualCards": {
    "title": "Virtual Cards",
    "badge": "Card service",
    "heading": "PayOol Virtual Cards",
    "description": "Choose your PayOol virtual card and pay online directly.",
    "status": "Available",
    "mostPopular": "Most popular",
    "currency": "Currency",
    "seeMore": "See more",
    "seeLess": "See less",
    "buyNow": "Buy now",
    "card": "Card",
    "featuresTitle": "Features"
  },

  // Account packages
  "accountPackages": "European TikTok Accounts",

  "accountPackagesList": {
    "virgin": {
      "name": "Blank European TikTok Account",
      "description": "Blank European TikTok account, eligible for monetization",
      "features": [
        "Blank European TikTok account",
        "Eligible for monetization",
        "Email & phone verified",
        "Works worldwide",
        "Delivery in 2h"
      ]
    },
    "liveAccess": {
      "name": "Live Access",
      "description": "European TikTok account with live access already enabled",
      "features": [
        "European TikTok account",
        "LIVE access already enabled",
        "Eligible for monetization",
        "Email & phone verified",
        "Works worldwide",
        "Delivery in 3h"
      ]
    },
    "followers": {
      "name": "+1000 Followers",
      "description": "European TikTok account with 1000+ fake followers for appearance",
      "features": [
        "European TikTok account",
        "+1000 followers (fake)",
        "Eligible for monetization",
        "LIVE access enabled",
        "Email & phone verified",
        "Works worldwide",
        "Delivery in 4h"
      ]
    }
  },

  // Account Instructions
  "accountInstructions": {
    "title": "Important Instructions",
    "subtitle": "Please read carefully before ordering",
    "important": "Important",
    "importantText_virgin": "This account is BLANK — it contains no videos, no followers and no views. You must create your own content to reach the monetization thresholds (1000 followers + 10,000 views). The account is delivered with credentials (email + password) and verified phone.",
    "importantText_liveAccess": "This account is BLANK but LIVE ACCESS is ALREADY ENABLED. It contains no videos, no followers and no views. You must create your own content to reach the monetization thresholds (1000 followers + 10,000 views). The account is delivered with credentials (email + password) and verified phone.",
    "importantText_followers": "This account contains +1000 FAKE followers and LIVE ACCESS is already enabled. It contains no videos and no views — the followers are for appearance only. You must create your own content to reach the monetization thresholds (1000 followers + 10,000 views). The account is delivered with credentials (email + password) and verified phone.",
    "confirmText": "I confirm that I have read and understood the above instructions and understand that the account is blank."
  },

  // Account Form
  "accountForm": {
    "title": "Account Creation",
    "subtitle": "Package",
    "desiredUsername": "Desired username (optional)",
    "desiredUsernamePlaceholder": "Ex: @myTikTokAccount",
    "submit": "Place order",
    "whatsappRequired": "WhatsApp number required"
  },

  // Payment
  "payment": {
  }
};

export default translation;
