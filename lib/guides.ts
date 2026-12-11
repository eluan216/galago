/**
 * High-intent public guides. Page copy, FAQ, HowTo and the markdown
 * alternate are all rendered from this module so they stay in sync.
 */

export type GuideSection = {
  heading: string;
  paragraphs: string[];
};

export type GuideStep = { name: string; text: string };

export type GuideFaq = { question: string; answer: string };

export type GuideLink = { href: string; title: string; description: string };

export type Guide = {
  path: string;
  title: string;
  description: string;
  eyebrow: string;
  h1: string;
  lede: string;
  sections: GuideSection[];
  steps?: { name: string; description: string; steps: GuideStep[] };
  faqs: GuideFaq[];
  related: GuideLink[];
  priority: number;
  changeFrequency: "weekly" | "monthly";
};

const markup =
  "Galago adds 10% on top of the provider cost for airtime, data and bills. The amount you confirm in the dashboard is what leaves your naira wallet. Paystack and the crypto processor may charge their own processing fees. Galago credits the naira amount those providers confirm.";

const billRefund =
  "Airtime, data and bill purchases debit your naira wallet when you submit them. If the provider confirms the purchase failed, Galago refunds that amount to your wallet automatically. A pending or unknown result stays pending. Galago does not treat an uncertain result as a failure, and a second purchase while the first is pending can charge you twice.";

const hold =
  "Marketplace orders use hold and release. Galago reserves the naira when you place the order. A confirmed delivery settles the reserve. A confirmed failure releases it, and the naira returns to your available balance. That release follows the provider status. You do not file a separate refund request for a failure the provider has already confirmed.";

const fund =
  "The wallet is denominated in Nigerian naira. Fund it with Paystack (card, bank transfer or USSD, from ₦100) or with crypto. USDT on TRC20 is the default crypto option. A crypto deposit is priced in US dollars, with a $10 minimum, and credited in naira at the dollar-to-naira rate configured for that deposit. On-screen currency conversions are for reference and do not change the stored balance.";

const catalogue =
  "Product names, price limits and availability come from the connected bill provider and can change. If a network, disco or bouquet is not in your dashboard, it is not available for purchase right now.";

const support =
  "For a charge you do not recognise, email support@galagong.com or use the contact form. Include the Galago account email and the transaction reference. Do not send your password, full card number or any provider API key.";

const refundLink: GuideLink = {
  href: "/hold-and-release",
  title: "How refunds work",
  description: "Holds, automatic bill refunds, and what pending means.",
};

const usdtLink: GuideLink = {
  href: "/pay-bills-with-usdt",
  title: "Pay bills with USDT",
  description: "Fund with USDT on TRC20, then spend naira on Nigerian bills.",
};

const hubLink: GuideLink = {
  href: "/airtime-data-bills",
  title: "Airtime, data and bills",
  description: "MTN, Airtel, Glo, 9mobile, electricity and cable TV.",
};

function networkGuide(input: {
  slug: string;
  name: string;
  description: string;
  lede: string;
  sections: GuideSection[];
  faqs: GuideFaq[];
}): Guide {
  return {
    path: `/airtime-data-bills/${input.slug}`,
    title: `${input.name} airtime and data`,
    description: input.description,
    eyebrow: "Nigeria",
    h1: `${input.name} airtime and data`,
    lede: input.lede,
    sections: input.sections,
    steps: {
      name: `How to buy ${input.name} airtime or data on Galago`,
      description: `Fund a naira wallet, choose ${input.name} in Bills, and follow the provider result.`,
      steps: [
        {
          name: "Fund the wallet",
          text: "Add naira with Paystack, or fund with USDT (TRC20) or another supported coin. The balance you spend is naira.",
        },
        {
          name: `Choose ${input.name}`,
          text: `Open Bills, pick airtime or data, and select the ${input.name} product listed in the catalogue. Enter the mobile number that should receive it.`,
        },
        {
          name: "Confirm the price",
          text: "The dashboard shows the amount Galago will debit, including the 10% markup on the provider cost. Submit once.",
        },
        {
          name: "Follow the result",
          text: "A delivered purchase stays charged. A confirmed failure is refunded to the wallet. Leave a pending purchase alone until its status resolves.",
        },
      ],
    },
    faqs: input.faqs,
    related: [hubLink, usdtLink, refundLink],
    priority: 0.7,
    changeFrequency: "weekly",
  };
}

export const guides: Guide[] = [
  {
    path: "/hold-and-release",
    title: "How refunds work",
    description:
      "Galago holds marketplace funds until delivery is confirmed, and automatically refunds airtime, data and bills when the provider confirms a failure.",
    eyebrow: "Wallet protection",
    h1: "Hold and release",
    lede: "A failed Galago purchase should not leave your naira stuck. Marketplace orders reserve funds until delivery is confirmed. Airtime, data and bills are refunded automatically when the provider confirms they failed.",
    sections: [
      {
        heading: "One wallet, two protections",
        paragraphs: [
          "Galago keeps a single naira balance. What happens to that balance depends on the product, because the bill provider and the marketplace provider do not settle the same way.",
          hold,
          billRefund,
        ],
      },
      {
        heading: "When the hold becomes a charge",
        paragraphs: [
          "On a marketplace order, the held amount leaves your available balance immediately, but it is not a final charge yet. Galago records a hold on the ledger. When the provider confirms delivery, the hold is settled and the order is completed.",
          "If the provider confirms the order failed, or cancels it, Galago releases the remaining hold. The naira is written back to the wallet and the order is marked failed. A partial delivery settles only the delivered portion and releases the rest.",
          "Releases are driven by provider status, including the order sync that checks open marketplace orders. Support can still look at a case, but a confirmed failure does not wait on a manual refund approval.",
        ],
      },
      {
        heading: "Airtime, data and utility bills",
        paragraphs: [
          "VTpass purchases for airtime, mobile data, electricity, TV and education debit the wallet at submission, for the provider cost plus 10%. Galago then sends the purchase to the provider.",
          "If that provider response is a confirmed failure, the same naira amount is credited back as a refund. If the provider has not given a final result, or the connection drops before a result arrives, the transaction stays pending. Check its status in the dashboard before you try again.",
          "An eSIM purchase, when that product is switched on, has its own provider reconciliation. Travel eSIMs are coming soon and cannot be bought until provider approval.",
        ],
      },
      {
        heading: "Deposits are separate from purchases",
        paragraphs: [
          "Paystack naira deposits and crypto deposits are credited only after the payment provider confirms them. A cancelled or failed deposit is not credited. A payment that the provider says succeeded, but which is missing from the wallet, needs the payment reference so support can trace the credit.",
          "Wallet refunds from failed purchases return naira to the Galago balance. They are not an automatic reversal to your bank card or USDT address.",
        ],
      },
      {
        heading: "What you pay",
        paragraphs: [markup, support],
      },
    ],
    steps: {
      name: "What happens when a bill purchase fails",
      description:
        "Galago debits the wallet, asks the provider, and refunds the wallet if the provider confirms failure.",
      steps: [
        {
          name: "You confirm the purchase",
          text: "Galago debits the quoted naira amount, including the 10% markup, and stores a pending transaction.",
        },
        {
          name: "The provider answers",
          text: "A delivered result completes the purchase. A confirmed failure triggers an automatic wallet refund for the same amount.",
        },
        {
          name: "If the result is unknown",
          text: "The transaction stays pending. Open it in the dashboard and check status. Do not submit a duplicate while it is pending.",
        },
      ],
    },
    faqs: [
      {
        question: "Does Galago hold my money until airtime is delivered?",
        answer:
          "Airtime, data and bills are debited when you submit them, then refunded automatically if the provider confirms the purchase failed. Marketplace orders are the ones placed on hold until delivery is confirmed.",
      },
      {
        question: "Is the refund automatic?",
        answer:
          "Yes, for a confirmed failure. Galago writes the naira back to your wallet from the provider result. You do not have to email support to release a failure the provider has already confirmed.",
      },
      {
        question: "What if the purchase is still pending?",
        answer:
          "Pending means the outcome is not confirmed. The naira stays with that transaction until status resolves. Do not place the same purchase again while it is pending.",
      },
      {
        question: "Will a failed bill return to my bank or USDT wallet?",
        answer:
          "The refund returns to your Galago naira balance. It is not an automatic card reversal or an on-chain USDT refund.",
      },
      {
        question: "Who do I contact if the balance looks wrong?",
        answer: support,
      },
    ],
    related: [hubLink, usdtLink, { href: "/faq", title: "FAQ", description: "Funding, fees, networks and support." }],
    priority: 0.8,
    changeFrequency: "monthly",
  },
  {
    path: "/pay-bills-with-usdt",
    title: "Pay Nigerian bills with USDT",
    description:
      "Fund a Galago naira wallet with USDT on TRC20, then pay Nigerian airtime, data, electricity and cable TV from the balance.",
    eyebrow: "USDT · TRC20",
    h1: "Pay bills with USDT",
    lede: "Galago turns a confirmed USDT deposit into naira, then spends that naira on Nigerian airtime, data and utility bills. You do not pay the disco or the telco in crypto directly.",
    sections: [
      {
        heading: "Why the wallet stays in naira",
        paragraphs: [
          "Nigerian bill providers settle in naira. Galago keeps one naira balance so a refund, a hold and a bill payment all use the same ledger. USDT is a way to fund that balance, not a second wallet.",
          fund,
        ],
      },
      {
        heading: "USDT on TRC20",
        paragraphs: [
          "In the wallet, crypto funding opens a hosted invoice. USDT (TRC20) is the default network. You can choose another supported coin, including USDT on ERC20, before you pay. Send the asset and network the invoice asks for. A transfer on the wrong network can be lost at the payment processor, and Galago cannot recover it from the chain.",
          "The invoice is priced in US dollars. The minimum is $10. Galago converts that dollar amount to naira with the dollar-to-naira rate configured for deposits, and credits the wallet only after the crypto processor confirms the payment.",
          "The reference exchange rates shown elsewhere in the app are for display. They do not replace the deposit rate, and they do not move naira that is already in the wallet.",
        ],
      },
      {
        heading: "What you can pay after the credit",
        paragraphs: [
          "From Bills you can buy airtime and mobile data, and pay electricity, TV and education products the catalogue lists. MTN, Airtel, Glo and 9mobile are the mobile networks. Electricity and cable TV use the disco or smartcard flow on those categories.",
          catalogue,
          "Travel eSIM purchases are coming soon. The eSIM page stays closed until the provider approves Galago, so a USDT deposit cannot be spent on an eSIM yet.",
        ],
      },
      {
        heading: "If the bill fails",
        paragraphs: [billRefund, hold, markup],
      },
    ],
    steps: {
      name: "How to pay a Nigerian bill with USDT",
      description:
        "Deposit USDT (TRC20), wait for the naira credit, then pay the bill from the Galago wallet.",
      steps: [
        {
          name: "Open your wallet",
          text: "Sign in, choose Fund with crypto, and leave the pay currency on USDT (TRC20) unless you mean to use a different network.",
        },
        {
          name: "Pay the invoice",
          text: "Enter at least $10 and complete the hosted invoice on the network it displays. Wait until the deposit shows as confirmed and the naira balance increases.",
        },
        {
          name: "Pay the bill in naira",
          text: "Open Bills, choose airtime, data, electricity, TV or education, and confirm the naira price. The wallet is debited in naira.",
        },
        {
          name: "Keep the reference",
          text: "If the provider confirms a failure, the naira returns to the wallet. If a confirmed deposit is missing, contact support with the payment reference.",
        },
      ],
    },
    faqs: [
      {
        question: "Can I send USDT straight to an electricity meter?",
        answer:
          "No. You fund the Galago naira wallet with USDT, then Galago pays the biller in naira through its bill provider.",
      },
      {
        question: "Which USDT network should I use?",
        answer:
          "Use the network on the invoice. The default option is TRC20. ERC20 is a different option. Mixing them up can lose the transfer at the payment processor.",
      },
      {
        question: "What is the minimum USDT deposit?",
        answer:
          "The minimum crypto deposit is $10 in dollar terms, not a fixed USDT peg beyond that invoice. Smaller amounts are rejected before an invoice is created.",
      },
      {
        question: "Does Galago add a fee on top of USDT?",
        answer:
          "The deposit is converted to naira at the configured dollar-to-naira rate. Bill prices then include a 10% markup on the provider cost. The crypto processor may also charge its own network or processing fee.",
      },
      {
        question: "What happens to the USDT if the bill fails?",
        answer:
          "The refund is naira in your Galago wallet, not a new USDT transfer. You can spend that naira on another purchase.",
      },
    ],
    related: [hubLink, refundLink, { href: "/contact", title: "Contact", description: "Ask about a deposit or a bill." }],
    priority: 0.9,
    changeFrequency: "weekly",
  },
  {
    path: "/airtime-data-bills",
    title: "Nigerian airtime, data and bills",
    description:
      "Buy MTN, Airtel, Glo and 9mobile airtime and data, and pay electricity and cable TV, from a Galago naira wallet.",
    eyebrow: "Nigeria",
    h1: "Airtime, data and bills",
    lede: "Galago is a naira wallet for Nigerian mobile top-ups and household bills. Fund it with Paystack or USDT, pay the provider price plus 10%, and get the naira back if the provider confirms the purchase failed.",
    sections: [
      {
        heading: "What you can pay",
        paragraphs: [
          "Bills covers five categories: airtime, mobile data, electricity, TV subscriptions and education. The live list is whatever the bill provider returns to your account. Galago does not keep a separate price list on this website.",
          "Mobile top-ups are for MTN, Airtel, Glo and 9mobile when those products are in the catalogue. Electricity uses a meter number and a prepaid or postpaid type. TV uses the smartcard or IUC the provider asks for. Education covers pins and result products the provider lists, such as exam pins when they are in the catalogue.",
          catalogue,
        ],
      },
      {
        heading: "How the naira moves",
        paragraphs: [fund, markup, billRefund],
      },
      {
        heading: "Pick a guide",
        paragraphs: [
          "Each network and bill type below explains the details that matter before you pay: what you type in, what a success looks like, and how a confirmed failure returns to the wallet.",
        ],
      },
    ],
    steps: {
      name: "How to pay airtime, data or a bill on Galago",
      description:
        "Fund naira, choose a catalogue product, and follow the provider status.",
      steps: [
        {
          name: "Create an account",
          text: "Sign up with email or Google. The wallet starts empty until a deposit is confirmed.",
        },
        {
          name: "Add naira",
          text: "Use Paystack from ₦100, or a crypto invoice. USDT on TRC20 is the default crypto network.",
        },
        {
          name: "Buy from Bills",
          text: "Choose the category, the provider product, and the phone, meter or smartcard. Confirm the naira total once.",
        },
        {
          name: "Read the status",
          text: "Delivered means the provider accepted the result Galago stored. Failed means the wallet was refunded. Pending means wait and check status.",
        },
      ],
    },
    faqs: [
      {
        question: "Which Nigerian networks can I top up?",
        answer:
          "Airtime and data are for the mobile products in the catalogue, which covers MTN, Airtel, Glo and 9mobile when the provider lists them.",
      },
      {
        question: "Can I pay PHCN or a disco from Galago?",
        answer:
          "Yes, when that distribution company is in the electricity catalogue. You verify the meter, choose prepaid or postpaid, and pay from the naira wallet.",
      },
      {
        question: "Can I renew DStv, GOtv or StarTimes?",
        answer:
          "TV subscriptions that the provider lists can be paid from the wallet after the smartcard or IUC is verified. Bouquet prices come from the provider at the time you pay.",
      },
      {
        question: "Is there a markup?",
        answer: markup,
      },
      {
        question: "Are travel eSIMs included?",
        answer:
          "No. Travel eSIM purchases are coming soon and stay switched off until the eSIM provider approves Galago.",
      },
    ],
    related: [
      { href: "/airtime-data-bills/mtn", title: "MTN", description: "MTN airtime and data bundles." },
      { href: "/airtime-data-bills/airtel", title: "Airtel", description: "Airtel airtime and data bundles." },
      { href: "/airtime-data-bills/glo", title: "Glo", description: "Glo airtime and data bundles." },
      { href: "/airtime-data-bills/9mobile", title: "9mobile", description: "9mobile airtime and data bundles." },
      { href: "/airtime-data-bills/electricity", title: "Electricity", description: "Prepaid and postpaid meter payments." },
      { href: "/airtime-data-bills/cable-tv", title: "Cable TV", description: "DStv, GOtv and StarTimes when listed." },
      usdtLink,
      refundLink,
    ],
    priority: 0.9,
    changeFrequency: "weekly",
  },
  networkGuide({
    slug: "mtn",
    name: "MTN",
    description:
      "Buy MTN airtime and MTN data in Nigeria from a Galago naira wallet funded with Paystack or USDT.",
    lede: "Top up an MTN line or buy an MTN data plan from your Galago wallet. You pay naira. If MTN's provider confirms the top-up failed, that naira comes back automatically.",
    sections: [
      {
        heading: "MTN airtime and data on Galago",
        paragraphs: [
          "MTN is the default network for a lot of Nigerian phone numbers. On Galago you do not transfer to an MTN merchant line. You open Bills, choose airtime or data, and pick the MTN product the catalogue shows.",
          "Airtime asks for the MTN number and an amount inside the minimum and maximum on that product. Data asks for the number and a plan from the current variation list. Plan names and sizes change with the provider, so the dashboard list is the price that will be charged, not a figure from this page.",
          "Use the mobile number that should receive the credit, in the format the form accepts. A wrong number is a completed delivery to that number. Galago cannot pull airtime back from a line that was topped up successfully.",
        ],
      },
      {
        heading: "Price and failure",
        paragraphs: [
          markup,
          billRefund,
          "A successful MTN data purchase should show as delivered, with the plan applied by the network. If the status stays pending, check it from the dashboard before you buy the same bundle again.",
        ],
      },
    ],
    faqs: [
      {
        question: "Can I buy MTN data with USDT?",
        answer:
          "Yes, indirectly. Deposit USDT (TRC20) into the naira wallet, wait for the credit, then buy the MTN data plan in Bills. The debit is in naira.",
      },
      {
        question: "Where do I see MTN SME or direct data plans?",
        answer:
          "In the data category, on the MTN product, as variations the provider is selling at that moment. If a plan you used last month is missing, the provider has not listed it.",
      },
      {
        question: "What if MTN airtime fails after I was debited?",
        answer:
          "If the provider confirms failure, Galago refunds the debited naira to your wallet. If the status is pending, wait and check status instead of paying again.",
      },
    ],
  }),
  networkGuide({
    slug: "airtel",
    name: "Airtel",
    description:
      "Buy Airtel airtime and Airtel data in Nigeria from a Galago naira wallet, with an automatic wallet refund if the provider confirms failure.",
    lede: "Airtel airtime and Airtel data are paid from the same naira wallet as the rest of Galago. Fund with Paystack or USDT, choose the Airtel product in Bills, and send it to an Airtel number.",
    sections: [
      {
        heading: "Airtel top-ups",
        paragraphs: [
          "Airtel data plans move often: daily, weekly and larger bundles show up as variations under the Airtel data product. Galago displays the provider's current name and price, then adds the 10% markup before you confirm.",
          "Airtime is an amount you choose within the product limits, sent to the Airtel number you enter. Galago does not ask for your Airtel PIN or your SIM toolkit. The provider applies the credit on the network side.",
          "Buying data for someone else uses their number in the phone field. You are responsible for that number. A delivered credit is not reversed by Galago because the recipient changed their mind.",
        ],
      },
      {
        heading: "Funding an Airtel purchase",
        paragraphs: [
          fund,
          "You can mix funding methods over time. A Paystack deposit and a USDT deposit land in the same naira balance, and an Airtel purchase spends that balance.",
          markup,
          billRefund,
        ],
      },
    ],
    faqs: [
      {
        question: "Does Galago sell Airtel SmartConnect or router plans?",
        answer:
          "Only when that product is in the data or airtime catalogue. Device and router bundles that the provider does not list cannot be purchased from Galago.",
      },
      {
        question: "Why is the Airtel price higher than the network menu?",
        answer:
          "Galago resells the provider cost at a 10% markup. The total in the dashboard is the wallet debit, and it is the amount refunded if the provider confirms the purchase failed.",
      },
      {
        question: "Can I use Airtel credit to pay an electricity bill?",
        answer:
          "No. Airtel airtime stays on the phone line. Electricity is a separate Bills category paid from the naira wallet.",
      },
    ],
  }),
  networkGuide({
    slug: "glo",
    name: "Glo",
    description:
      "Buy Glo airtime and Glo data in Nigeria with a Galago naira wallet funded by Paystack or USDT (TRC20).",
    lede: "Glo airtime and Glo data bundles are available from Galago when the bill provider lists them. You pay from naira, including a 10% markup, and a confirmed failure returns that naira to the wallet.",
    sections: [
      {
        heading: "Glo data and talk time",
        paragraphs: [
          "Glo customers often buy larger data plans as well as everyday airtime. On Galago both sit under Bills. Data shows named variations with the provider's price. Airtime takes an amount and the Glo number.",
          "The catalogue is not a promise that every Glo campus or night plan is stocked. If a variation is absent, Galago cannot force it through. Choose another listed plan or check later.",
          "Delivery is the provider's result, not a screenshot of your SMS inbox. When the transaction is delivered, Galago has stored a successful provider response. If the line does not reflect it, check the number you entered and then contact support with the transaction reference.",
        ],
      },
      {
        heading: "Refunds and markup",
        paragraphs: [markup, billRefund, hold],
      },
    ],
    faqs: [
      {
        question: "Can I gift Glo data from Galago?",
        answer:
          "Enter the Glo number that should receive the plan. Galago sends that number to the provider. There is no separate gifting step.",
      },
      {
        question: "Is Glo airtime instant?",
        answer:
          "Many top-ups complete as soon as the provider responds. Galago still waits for that response. Until then the transaction is pending, and you should not retry it.",
      },
      {
        question: "Do marketplace holds apply to Glo data?",
        answer:
          "No. Glo airtime and data use the bill flow: debit on submit, automatic wallet refund on a confirmed failure. Hold and release is for marketplace orders.",
      },
    ],
  }),
  networkGuide({
    slug: "9mobile",
    name: "9mobile",
    description:
      "Buy 9mobile airtime and 9mobile data in Nigeria from a Galago naira wallet, when the provider catalogue lists them.",
    lede: "9mobile airtime and data can be bought from the Galago wallet when the bill provider is offering those products. Availability is sometimes thinner than MTN or Airtel, and the dashboard list is the source of truth.",
    sections: [
      {
        heading: "When 9mobile is available",
        paragraphs: [
          "Open Bills and look for 9mobile under airtime or data. If it is missing, the provider has not listed it for this account, and the website cannot sell it on the side.",
          "When it is listed, airtime is an amount within the product limits and data is a variation. Enter the 9mobile number that should receive the value. Double-check the prefix: a number that has ported networks may not match the brand you remember.",
          "Ported numbers are billed by the network that currently serves them. If you are unsure, confirm the line before you pay. A delivered top-up to the network Galago sent cannot be clawed back as a Galago refund.",
        ],
      },
      {
        heading: "The same wallet rules",
        paragraphs: [
          fund,
          markup,
          billRefund,
          "9mobile purchases do not use the marketplace hold. The hold-and-release flow is for marketplace orders only.",
        ],
      },
    ],
    faqs: [
      {
        question: "Why can't I see 9mobile data plans?",
        answer:
          "The data category only shows variations the provider returns. An empty 9mobile list means there is nothing to buy until the provider publishes plans again.",
      },
      {
        question: "Does 9mobile cost an extra fee beyond 10%?",
        answer:
          "No separate 9mobile fee. The wallet debit is the provider cost plus the standard 10% markup, shown before you submit.",
      },
      {
        question: "Can I fund a 9mobile top-up with USDT?",
        answer:
          "Yes. Credit the naira wallet with USDT on TRC20, then buy 9mobile from Bills in naira.",
      },
    ],
  }),
  {
    path: "/airtime-data-bills/electricity",
    title: "Pay electricity bills in Nigeria",
    description:
      "Pay Nigerian prepaid and postpaid electricity from a Galago naira wallet. Meter payments refund automatically when the provider confirms a failure.",
    eyebrow: "Bills",
    h1: "Pay electricity bills",
    lede: "Pay a Nigerian electricity meter from your Galago naira wallet. Galago verifies the meter when the provider requires it, debits naira plus a 10% markup, and refunds the wallet if the provider confirms the payment failed.",
    sections: [
      {
        heading: "Prepaid and postpaid",
        paragraphs: [
          "Electricity sits in the electricity category in Bills. Choose the distribution company the catalogue lists, then choose prepaid or postpaid. Prepaid payments are the ones that return a token. Postpaid payments are applied to the account the provider verifies.",
          "Distribution companies commonly include Ikeja Electric, Eko Electricity, Abuja Electricity and other discos the provider currently supports. Galago does not hard-code that list. If your disco is not on screen, it cannot be paid in this session.",
          "Enter the meter number and verify before you pay when the form asks you to. The verified name is your check that the meter belongs to the right customer. Paying the wrong meter is not undone by the failure refund, because a wrong-but-successful payment is a delivery.",
        ],
      },
      {
        heading: "Tokens, markup and refunds",
        paragraphs: [
          "After a delivered prepaid payment, Galago stores the provider token or purchased code on the transaction when the provider returns one. Keep that code. Galago support cannot invent a token the provider did not issue.",
          markup,
          billRefund,
          fund,
        ],
      },
      {
        heading: "What this is not",
        paragraphs: [
          "Galago is not the distribution company. Outages, tariff bands and meter registration stay with the disco. A delivered token that the meter rejects is a provider or disco issue: contact support with the transaction reference and the token text rather than paying the same meter again immediately.",
          "USDT does not go to the meter. It funds the naira wallet, and the wallet pays the disco through the bill provider.",
        ],
      },
    ],
    steps: {
      name: "How to pay a Nigerian electricity bill on Galago",
      description:
        "Verify the meter, pay from naira, and store the token if the provider issues one.",
      steps: [
        {
          name: "Fund naira",
          text: "Add enough naira for the bill plus the 10% markup, using Paystack or a confirmed USDT (TRC20) deposit.",
        },
        {
          name: "Select the disco",
          text: "Open Bills, choose electricity, and pick the distribution company. Choose prepaid or postpaid.",
        },
        {
          name: "Verify the meter",
          text: "Enter the meter number and run verification. Check the customer name before you continue.",
        },
        {
          name: "Pay once and read the status",
          text: "Confirm the naira total. On success, copy any token from the transaction. On a confirmed failure, the wallet is refunded. On pending, check status before you retry.",
        },
      ],
    },
    faqs: [
      {
        question: "Will I get a prepaid token?",
        answer:
          "When the provider returns a token or purchased code for a delivered prepaid payment, Galago shows it on the transaction. If the payment is still pending, there is no token yet.",
      },
      {
        question: "Can I pay Ikeja Electric or Eko Electricity with USDT?",
        answer:
          "You can fund Galago with USDT and then pay those discos in naira when they appear in the electricity catalogue.",
      },
      {
        question: "What is the minimum electricity payment?",
        answer:
          "The minimum and maximum are the ones the provider sets for that disco, shown on the product. Galago also requires a positive amount it can price in kobo.",
      },
      {
        question: "I was debited and the meter has no token. Was I refunded?",
        answer:
          "Only a confirmed failure is refunded automatically. If the status is pending or delivered, do not assume a refund. Open the transaction, and contact support with the reference if a delivered payment has no token.",
      },
    ],
    related: [hubLink, usdtLink, refundLink],
    priority: 0.7,
    changeFrequency: "weekly",
  },
  {
    path: "/airtime-data-bills/cable-tv",
    title: "Pay cable TV in Nigeria",
    description:
      "Renew Nigerian cable TV from a Galago naira wallet. DStv, GOtv and StarTimes can be paid when the provider lists them, with wallet refunds on confirmed failures.",
    eyebrow: "Bills",
    h1: "Pay cable TV",
    lede: "Renew Nigerian cable TV from your Galago naira wallet. Galago verifies the smartcard or IUC, charges the provider price plus 10%, and refunds the wallet if the provider confirms the payment failed.",
    sections: [
      {
        heading: "DStv, GOtv, StarTimes and the catalogue",
        paragraphs: [
          "TV subscriptions are their own category in Bills. The brands people usually need are DStv, GOtv and StarTimes. They can be paid when the provider lists that product. Bouquet names and prices are the provider's current variations, not a fixed menu on this page.",
          "Have the smartcard or IUC number ready. Galago verifies TV accounts before purchase. The name that comes back should match the subscriber you mean to pay. A successful renewal on the wrong card is a completed payment.",
          catalogue,
        ],
      },
      {
        heading: "Price, funding and refunds",
        paragraphs: [
          "Choose the bouquet variation. The price you confirm includes Galago's 10% markup on the provider amount. Fund the wallet first with Paystack or with USDT on TRC20 so the naira balance covers that total.",
          billRefund,
          "A delivered TV payment means the provider accepted it. Decoder activation can still take time on the broadcaster's side. If the transaction is delivered and the decoder stays inactive, contact support with the reference rather than paying the same bouquet again.",
          hold,
        ],
      },
    ],
    steps: {
      name: "How to renew cable TV on Galago",
      description:
        "Verify the smartcard, pay the bouquet in naira, and follow the provider status.",
      steps: [
        {
          name: "Fund the wallet",
          text: "Add naira with Paystack or a confirmed crypto deposit. USDT (TRC20) is the default crypto option.",
        },
        {
          name: "Choose the TV product",
          text: "Open Bills, select TV, and pick the broadcaster the catalogue lists. Choose the bouquet variation.",
        },
        {
          name: "Verify the card",
          text: "Enter the smartcard or IUC and verify. Check the subscriber name.",
        },
        {
          name: "Pay and wait for status",
          text: "Submit once. Delivered completes the charge. A confirmed failure refunds the wallet. Pending should be checked, not repeated.",
        },
      ],
    },
    faqs: [
      {
        question: "Can I pay DStv with USDT?",
        answer:
          "Yes, by funding the naira wallet with USDT (TRC20) and then paying the DStv product in naira when it is listed.",
      },
      {
        question: "Do bouquet prices include commission?",
        answer:
          "The price you confirm includes a 10% markup on the provider cost. That full amount is what a confirmed failure returns to the wallet.",
      },
      {
        question: "What if my decoder does not clear after a successful payment?",
        answer:
          "If Galago shows delivered, the provider accepted the payment. Contact support with the transaction reference. Paying the bouquet a second time can charge you again.",
      },
      {
        question: "Is cable TV on hold until the decoder clears?",
        answer:
          "No. TV payments debit the wallet at submission. The automatic refund runs when the provider confirms failure, not when the decoder finishes refreshing.",
      },
    ],
    related: [hubLink, usdtLink, refundLink],
    priority: 0.7,
    changeFrequency: "weekly",
  },
];

export function getGuide(path: string): Guide {
  const guide = guides.find((item) => item.path === path);
  if (!guide) {
    throw new Error(`Missing guide: ${path}`);
  }
  return guide;
}

export function getNetworkGuide(slug: string): Guide | undefined {
  return guides.find((item) => item.path === `/airtime-data-bills/${slug}`);
}

export function networkGuideParams(): { network: string }[] {
  return guides
    .filter((item) => item.path.startsWith("/airtime-data-bills/"))
    .map((item) => ({
      network: item.path.slice("/airtime-data-bills/".length),
    }));
}

export function guideMarkdown(guide: Guide, canonicalUrl: string): string {
  const lines: string[] = [
    `# ${guide.h1}`,
    "",
    `Source: [${guide.h1}](${canonicalUrl})`,
    "",
    guide.lede,
    "",
  ];

  for (const section of guide.sections) {
    lines.push(`## ${section.heading}`, "");
    for (const paragraph of section.paragraphs) {
      lines.push(paragraph, "");
    }
  }

  if (guide.steps) {
    lines.push(`## ${guide.steps.name}`, "", guide.steps.description, "");
    guide.steps.steps.forEach((step, index) => {
      lines.push(`${index + 1}. **${step.name}.** ${step.text}`);
    });
    lines.push("");
  }

  if (guide.faqs.length > 0) {
    lines.push("## FAQ", "");
    for (const faq of guide.faqs) {
      lines.push(`### ${faq.question}`, "", faq.answer, "");
    }
  }

  if (guide.related.length > 0) {
    lines.push("## Related", "");
    for (const link of guide.related) {
      lines.push(`- [${link.title}](${link.href}): ${link.description}`);
    }
    lines.push("");
  }

  return lines.join("\n").trim() + "\n";
}
