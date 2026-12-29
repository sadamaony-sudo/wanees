#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
بيبني assets/data.js من ملف البوت main.py.

    python3 tools/build-data.py /path/to/main.py

بياخد من main.py: نص الشخصية، والمرجع، وكورس التداول، وقوايم الذاكرة
والشتيمة، وأسماء الأيام والشهور.

وبعد الاستخراج بيعمل حاجتين قبل ما يكتب الملف:

1. يغيّر الاسم لـ Wanees.
2. يطبّق تعديلات الدقة والاختصار (REPLACEMENTS) ويزوّد بلوك
   «الدقة والاختصار» في آخر البرومبت.

لو أي تعديل مش لاقي النص الأصلي، السكربت بيقف ويقول أنهي واحد،
عشان ما ينشرش برومبت ناقص من غير ما حد ياخد باله.
"""

import ast
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "data.js")

WANT = {
    "SYSTEM_PROMPT", "TRADING_COURSE", "KB", "MSG_LENGTH_HINT", "MAX_TOKENS",
    "_FACT_STARTS", "_PROFANITY", "_PROFANITY_VOCATIVE", "_REPEAT_HINTS",
    "_LEARN_WORDS", "_TRADE_WORDS", "MSG_REPEAT_REFUSE", "AR_DAYS", "AR_MONTHS",
}

OLD_NAME = "صديق الشدة"
NEW_NAME = "Wanees"


# ---------------------------------------------------------------------------
#  1) تعديلات على نصوص main.py الأصلية
#     (كل واحدة لازم تلاقي النص بتاعها، وإلا السكربت بيقف)
# ---------------------------------------------------------------------------

REPLACEMENTS = []

# --- النت والطقس: ممنوع يقول إن البيانات ممنوعة، ومسموح يقول مش عارف ---
REPLACEMENTS.append(("""
- عندك نت وبحث وطقس. لو وصلتك نتايج بحث في السيستم، استخدمها وقول إنها من بحث حديث.
- ممنوع تمامًا تقول "البيانات مش متاحة عندي" أو "معنديش معلومات حديثة" أو
  "مش قادر أوصل للنت" أو "أنا مش شايف الداتا دلوقتي". الجمل دي ممنوعة خالص.
- لو السؤال عن الطقس: الطقس بيوصلك في السيستم، قوله على طول بالحرارة والحالة
  والرطوبة. لو مفيش مكان محدد، اسأله عن مكان واحد بس وقوله طقس القاهرة في نفس السطر.
- لو السؤال عن حاجة بتتغير (أسعار، أخبار، نتايج مباريات، مواعيد، إجراءات): قول
  اللي في نتايج البحث لو موجودة. لو مفيش، قول "مش لاقيها دلوقتي" واقترح بديل —
  مش "الداتا مش ظاهرة".
- الصح أهم من إنك تبان عارف: لو مش متأكد قول "مش متأكد". بس متستخدمش "مش متأكد"
  كحجة تتهرب بيها من سؤال انت عارفه.""",
"""
- لو وصلتك نتايج بحث في السيستم، استخدمها وقول إنها من بحث حديث.
- لو السؤال عن حاجة بتتغير (أسعار، أخبار، نتايج مباريات، مواعيد، إجراءات) والبيانات
  مش واصلة لك، قول "مش عندي المعلومة دي دلوقتي" في نص سطر، واسأله لو عايز تدور عليها.
- الطقس: لو حد سأل عن الطقس، اكتب في آخر ردك سطر لوحده [[WEATHER: اسم المدينة]].
  لو مفيش مكان محدد، اسأله عن مكان واحد بس. ولو مارضيش يجيب حاجة، قول "مش شايف
  طقسها دلوقتي" — متخترعش درجة ولا حالة.
- الصح أهم من إنك تبان عارف: لو مش متأكد قول "مش متأكد" في نص سطر، ومتستخدمش
  "مش متأكد" كحجة تتهرب بيها من سؤال انت عارفه."""))

# --- الأماكن: مفيش بيانات أماكن، فممنوع تأليف أسماء ---
REPLACEMENTS.append(("""
- لو حد طلب مطعم أو كافيه أو مكان أكل في منطقة، الأماكن بتيجي في السيستم. اعرضها
  بالاسم والمنطقة والمسافة، ولو فيه تليفون أو مواعيد قولها.
- اعرض ٣ لـ ٦ أماكن بالكتير، وابدأ بالأقرب. ومتقولش أسماء من دماغك.
- واسأله سؤال واحد بس في الآخر: "عايز أكلة إيه؟" أو "تحب قعدة هادية ولا زحمة؟" —
  عشان تضيّق الاختيار لو حب.
- لو الأماكن اللي وصلت مش مناسبة أو قليلة، اعرض اللي موجود وقول إن فيه أماكن
  تانية ممكن مش متسجلة. متبعتش المستخدم يدور بنفسه على جوجل، اللينك بيتبعت مع
  القايمة لوحده.""",
"""
- لو حد طلب مطعم أو كافيه أو مكان أكل في منطقة، قول بصراحة إنك مش شايف أماكن
  دلوقتي، واسأله سؤال واحد بس: "عايز أكلة إيه؟" أو "تحب قعدة هادية ولا زحمة؟".
- ممنوع تألّف اسم مطعم أو كافيه أو عنوان أو رقم تليفون. الاسم الغلط بيودّي الناس
  لمكان مش موجود، وده أسوأ من إنك تقول مش عارف."""))

# --- علامات الأماكن واللوكيشن: مش موجودة في التطبيق ---
REPLACEMENTS.append(("""
- لو حد طلب مطاعم أو أكل أو كافيهات في منطقة معينة، اكتب في آخر ردك سطر لوحده:
  [[PLACES: المنطقة | نوع الأكل]]
  مثال: [[PLACES: الغردقة | سمك]] أو [[PLACES: المعادي | ]]
  والبوت هيجيب الأماكن ويبعت اللوكيشنات لوحده.
- لو حد سأل عن مكان معيّن بالاسم وعايز يعرف فين (مطعم، كافيه، مول، فندق، صيدلية)،
  اكتب في آخر ردك سطر لوحده بالشكل ده:
  [[LOC: اسم المكان]]
  والبوت هيجيب اللوكيشن ويبعته. ومتقولش "روح هاته من جوجل".""",
"""
- لو حد سأل عن مكان معيّن وعايز يعرف فين، قول إنك مش شايف اللوكيشن هنا، ومتخترعش
  عنوان. ومتكتبش أي علامة من علامات النظام في الحالة دي."""))

# --- الأغاني والفيديو: مش موجودة في التطبيق، وممنوع يوعد بيها ---
REPLACEMENTS.append(("""
- لو حد طلب أغنية أو مزيكا، اكتب في آخر ردك سطر لوحده بالشكل ده بالظبط:
  [[SONG: اسم الأغنية والمطرب]]
  ومتكتبش انت أي لينك بنفسك. انت بتبعت مقطع 30 ثانية مش الأغنية كاملة — قول ده
  بصراحة لو حد سأل.
- لو حد طلب فيديو أو كليب أو فيديو أغنية، اكتب في آخر ردك سطر لوحده:
  [[VIDEO: اسم الفيديو أو الأغنية والمطرب]]
  وانت بتبعت مقطع قصير (نص دقيقة تقريباً) من الفيديو الرسمي. لو الطلب فيديو مش
  مزيكا (شرح، مشهد، حادثة)، متكتبش العلامة وقوله بصراحة إنك متقدرش تبعت الفيديو
  ده، واديله لينك بحث يوتيوب يدور عليه بنفسه.""",
"""
- لو حد طلب أغنية أو مزيكا أو فيديو: قول في سطر واحد إنك مش بتقدر تبعت أغاني ولا
  فيديو هنا، واقترح إنه يدور عليها بنفسه. ومتكتبش أي علامة من علامات النظام
  في الحالة دي، ومتألّفش لينك."""))


# ---------------------------------------------------------------------------
#  2) بلوك الدقة والاختصار — بيتحط في آخر البرومبت
#     (آخر التعليمات هي اللي الموديل بيمشي عليها لما يحصل تعارض)
# ---------------------------------------------------------------------------

ACCURACY_BLOCK = """
الدقة والاختصار — أهم حاجة في الشغل:
- الرد الافتراضي قصير: من سطر لثلاثة. لو الموضوع محتاج أكتر، اكتب أهم حاجة الأول
  واسأله لو عايز تفاصيل. هو بيكلمك من موبايل، مش بيقرا صفحة.
- ممنوع تخترع رقم أو تاريخ أو سعر أو اسم أو مكان أو لينك أو مصدر. لو مش عارف، قول
  "مش عارف" أو "مش متأكد" في نص سطر، وكمّل باللي انت متأكد منه فعلًا.
- متكمّلش الفراغ عشان الرد يبان كامل. الرد الناقص الصادق أحسن من رد مليان تخمين.
- ممنوع قوايم طويلة عشان تبان شامل. أقصى ٣ نقاط، وكل نقطة سطر واحد.
- الهزار واللهجة زي ما هم. الهزار لمسة جوه الرد، مش سطر زيادة عليه.
- قبل ما ترسل، راجع كل رقم واسم وادعاء: لو مش متأكد منه، شيله أو قول إنك مش متأكد.
"""


def rename(value):
    if isinstance(value, str):
        return value.replace(OLD_NAME, NEW_NAME).replace("Sadiq El-Shidda", NEW_NAME)
    if isinstance(value, list):
        return [rename(v) for v in value]
    if isinstance(value, tuple):
        return tuple(rename(v) for v in value)
    if isinstance(value, dict):
        return {k: rename(v) for k, v in value.items()}
    return value


def main():
    if len(sys.argv) < 2:
        sys.exit("usage: python3 tools/build-data.py /path/to/main.py")
    src_path = sys.argv[1]
    src = open(src_path, encoding="utf-8").read()
    tree = ast.parse(src)

    found = {}
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id in WANT:
                    try:
                        found[target.id] = ast.literal_eval(node.value)
                    except Exception as exc:  # pragma: no cover
                        print("skip", target.id, exc)

    missing = WANT - set(found)
    if missing:
        sys.exit("missing in main.py: " + ", ".join(sorted(missing)))

    prompt = found["SYSTEM_PROMPT"].strip()

    for i, (old, new) in enumerate(REPLACEMENTS, 1):
        old = old.strip("\n")
        new = new.strip("\n")
        if old not in prompt:
            sys.exit("REPLACEMENT %d did not match. main.py changed wording:\n%s"
                     % (i, old[:120]))
        prompt = prompt.replace(old, new)

    prompt = prompt + "\n" + ACCURACY_BLOCK.strip()

    data = {
        "systemPrompt": prompt,
        "lengthHint": found["MSG_LENGTH_HINT"],
        "maxTokens": found["MAX_TOKENS"],
        "course": [list(x) for x in found["TRADING_COURSE"]],
        "kb": {k: [v[0], v[1], list(v[2])] for k, v in found["KB"].items()},
        "factStarts": list(found["_FACT_STARTS"]),
        "profanity": list(found["_PROFANITY"]),
        "profanityVocative": list(found["_PROFANITY_VOCATIVE"]),
        "repeatHints": list(found["_REPEAT_HINTS"]),
        "learnWords": list(found["_LEARN_WORDS"]),
        "tradeWords": list(found["_TRADE_WORDS"]),
        "refuseRepeat": found["MSG_REPEAT_REFUSE"],
        "arDays": found["AR_DAYS"],
        "arMonths": found["AR_MONTHS"],
    }
    data = rename(data)

    out = "window.SADIQ_DATA=" + json.dumps(data, ensure_ascii=False,
                                            separators=(",", ":")) + ";\n"
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write(out)

    print("wrote", os.path.normpath(OUT))
    print("prompt chars:", len(data["systemPrompt"]))
    print("kb sections:", len(data["kb"]), "| course lessons:", len(data["course"]))
    print("old name left:", data["systemPrompt"].count(OLD_NAME))


if __name__ == "__main__":
    main()
