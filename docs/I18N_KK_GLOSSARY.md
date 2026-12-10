# Kazakh interface glossary (RU → KZ)

This glossary lists the terms the Kazakh (KZ) interface uses, next to the Russian
interface wording. It is a review sheet for a native speaker: the terms below match
the catalogues in [frontend/src/i18n/kk/](../frontend/src/i18n/kk/), the role labels
on the People page and the account emails in [apps/api/mail.py](../apps/api/mail.py).
Rows marked *reference* are portal terms the interface does not show yet; they fix the
wording for future text. A change agreed here has to be made in those files too.

**For the reviewer (по-русски).** Проверьте колонку «KZ». Термины с пометкой
**G** взяты из казахской версии портала госзакупок и меняются только при явной
ошибке. Пометка **IZ2** означает, что на портале термина не нашлось и перевод выбран
нами: эти строки важнее всего проверить. Замечания пишите в колонку «Note» или
отдельным списком с номером строки.

## Sources and conventions

- **G**: the Kazakh interface of the public procurement portal goszakup.gov.kz
  (old.goszakup.gov.kz/kz: registers of contracts, participants and announcements,
  search filters and the unscrupulous-participants register), read on 9 December 2026.
- **IZ2**: not found on the portal; chosen for this interface from common Kazakh
  usage. Needs native review.
- Source names, company names and stored source text are never translated.
- Saved AI explanations are not translated into Kazakh. The KZ interface shows the
  saved Russian version with the note «Түсіндірме орыс тілінде». The API reference
  stays in English.
- Interface emails (address confirmation, password reset) use the same terms.

## Procurement

| # | RU | KZ | Source | Note |
| --- | --- | --- | --- | --- |
| 1 | Государственные закупки | Мемлекеттік сатып алу | G | |
| 2 | Закупка | Сатып алу | G | |
| 3 | Реестр государственных закупок | Мемлекеттік сатып алу тізілімі | G | |
| 4 | Заказчик | Тапсырыс беруші | G | |
| 5 | Организатор | Ұйымдастырушы | G | *reference* |
| 6 | Поставщик | Өнім беруші | G | Decided; the portal also uses «Жеткізуші» |
| 7 | Потенциальный поставщик | Әлеуетті өнім беруші | G | *reference* |
| 8 | Договор | Шарт | G | |
| 9 | Реестр договоров | Шарттар тізілімі | G | *reference* |
| 10 | Дополнительное соглашение | Қосымша келісім | G | |
| 11 | Сумма договора | Шарт сомасы | G | *reference* |
| 12 | Дата заключения | Жасасу күні | G | *reference* |
| 13 | Объявление | Хабарландыру | G | *reference* |
| 14 | Лот | Лот | G | |
| 15 | Способ закупки | Сатып алу тәсілі | G | |
| 16 | Открытый конкурс / Конкурс | Ашық конкурс / Конкурс | G | Interface method tag shows «Конкурс»; the source text is the tooltip |
| 17 | Аукцион | Аукцион | G | |
| 18 | Запрос ценовых предложений | Баға ұсыныстары | IZ2 | Portal filter reads «Бағалы ұсыныстарға сұраным» (sic); the interface shows the short form |
| 19 | Из одного источника | Бір көзден | G | |
| 20 | Электронный магазин | Электрондық дүкен | G | Portal spells «Электронды дүкен» |
| 21 | Товар / Работа / Услуга | Тауар / Жұмыс / Көрсетілетін қызмет | G | *reference* |
| 22 | Реестр недобросовестных участников (РНУ) | Жосықсыз қатысушылар тізілімі (ЖҚТ) | G | |
| 23 | Отметка о победителе | Жеңімпаз белгісі | IZ2 | «Победитель» not found on the portal pages read |
| 24 | Регион | Өңір | G | Portal: «Қатысушы өңірі» |
| 25 | Статус | Мәртебесі | G | |

## Companies, people and identifiers

| # | RU | KZ | Source | Note |
| --- | --- | --- | --- | --- |
| 26 | Компания | Компания | IZ2 | |
| 27 | БИН | БСН | G | |
| 28 | ИИН | ЖСН | G | *reference* |
| 29 | ИП / КХ | ЖК / ШҚ | G | Legal-form badge shows «ЖК» for ИП; company names stay as saved |
| 30 | ТОО | ЖШС | G | Legal-form badge; company names stay as saved |
| 31 | Учредитель | Құрылтайшы | G | People page role label |
| 32 | Руководитель (директор) | Басшы | IZ2 | Not found on the portal |
| 33 | Владелец | Иесі | IZ2 | Graph legend; «Ортақ иесі» = shared owner |
| 34 | Человек / Люди | Адам / Адамдар | IZ2 | |
| 35 | ОКЭД | ЭҚЖЖ | IZ2 | Standard abbreviation, not seen on the portal |
| 36 | Идентификатор | Сәйкестендіргіш | IZ2 | |
| 37 | Адрес | Мекенжай | IZ2 | |
| 38 | Телефон | Телефон | IZ2 | |
| 39 | Электронная почта | Электрондық пошта | IZ2 | |
| 40 | Общий контакт | Ортақ байланыс дерегі | IZ2 | «Контакт» = contact detail, not a person |

## Tax checks (KGD)

| # | RU | KZ | Source | Note |
| --- | --- | --- | --- | --- |
| 41 | КГД | МКК | G | Portal: «ҚР ҚМ МКК» |
| 42 | Налоговая задолженность / налоговый долг | Салық берешегі | IZ2 | Decided: «берешек» for every debt, never «қарыз» |
| 43 | Регистрация налогоплательщика | Салық төлеушіні тіркеу | IZ2 | |
| 44 | Списки КГД | МКК тізімдері | IZ2 | |
| 45 | Реестр | Тізілім | G | |

## Review and analysis

| # | RU | KZ | Source | Note |
| --- | --- | --- | --- | --- |
| 46 | Группа связей / Группы связей | Байланыс тобы / Байланыс топтары | IZ2 | |
| 47 | Связь | Байланыс | IZ2 | |
| 48 | Приоритет проверки | Тексеру басымдығы | IZ2 | Not a probability of wrongdoing |
| 49 | Проверка | Тексеру | IZ2 | |
| 50 | Кандидаты на проверку | Тексеруге үміткерлер | IZ2 | Kept for now; to be checked by the reviewer |
| 51 | Слабый / Умеренный / Сильный признак | Әлсіз / Орташа / Күшті белгі | IZ2 | |
| 52 | Сведения | Мәліметтер | IZ2 | Saved evidence |
| 53 | Источник | Дереккөз | IZ2 | |
| 54 | Анализ | Талдау | IZ2 | |
| 55 | Объяснение (ИИ) | Түсіндірме (ЖИ) | IZ2 | ЖИ = жасанды интеллект |
| 56 | Объяснение на русском | Түсіндірме орыс тілінде | IZ2 | Note on saved explanations |
| 57 | Доступно только на английском | Тек ағылшын тілінде қолжетімді | IZ2 | Older saved explanations |
| 58 | Снимок графа | Граф нұсқасы | IZ2 | Decided; immutable saved graph version |
| 59 | Граф | Граф | IZ2 | |
| 60 | Не указано / Нет данных | Көрсетілмеген / Деректер жоқ | IZ2 | Missing data ≠ confirmed absence |

## Interface and account

| # | RU | KZ | Source | Note |
| --- | --- | --- | --- | --- |
| 61 | Рабочая область | Жұмыс кеңістігі | IZ2 | |
| 62 | Обзор | Шолу | IZ2 | |
| 63 | Настройки | Баптаулар | IZ2 | |
| 64 | Анимация | Анимация | IZ2 | |
| 65 | Вписать (граф в окно) | Сыйғызу | IZ2 | Graph toolbar button |
| 66 | Раскладка (сохранённая) | Орналасу | IZ2 | Saved graph view |
| 67 | Вид списка | Тізім түрі | IZ2 | |
| 68 | Войти / Выйти | Кіру / Шығу | IZ2 | |
| 69 | Регистрация | Тіркелу | IZ2 | |
| 70 | Пароль | Құпиясөз | IZ2 | |
| 71 | Сбросить пароль | Құпиясөзді қалпына келтіру | IZ2 | Also the reset email |
| 72 | Подтвердить почту | Поштаны растау | IZ2 | Confirmation email button |

## Open questions for the reviewer

1. «Басшы» for «руководитель / директор»: is «Директор» preferable in company cards?
2. «Ортақ байланыс дерегі» for a shared contact detail: natural, or too long for
   buttons and filters?
3. «Тексеруге үміткерлер» for «кандидаты на проверку»: natural for a list title?

Decided: «Өнім беруші» for «поставщик», «Нұсқа» for a graph snapshot and
«Салық берешегі» for tax debt.
