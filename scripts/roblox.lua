-- // =========================================================================
-- // YOXIUM APPLE DYNAMIC ISLAND & 3D CHAMS LYRICS (AMOLED + LUCIDE EDITION)
-- // Синхронизация с Yoxium API: http://127.0.0.1:4545
-- // =========================================================================

local TweenService = game:GetService("TweenService")
local RunService   = game:GetService("RunService")
local HttpService  = game:GetService("HttpService")
local Debris       = game:GetService("Debris")
local UserInputService = game:GetService("UserInputService")
local Players      = game:GetService("Players")
local CoreGui      = game:GetService("CoreGui")

local LocalPlayer = Players.LocalPlayer
local Camera = workspace.CurrentCamera or workspace:WaitForChild("Camera")

local API_BASE = "http://127.0.0.1:4545"

-- =========================================================================
-- НАСТРОЙКИ (КОНФИГ) — МОЖНО МЕНЯТЬ ЦВЕТА И СТИЛЬ ПОД СЕБЯ
-- =========================================================================
local CONFIG = {
    -- 1. ЦВЕТОВАЯ СХЕМА (AMOLED THEME)
    BackgroundTransparency = 0,
    LyricsColor        = Color3.fromRGB(225, 45, 45),
    LyricsAccentColor  = Color3.fromRGB(225, 45, 45),
    LyricsEnabled      = true,
    LyricsMode         = "world",
    LyricsFollowPlayer = true,
    LyricsFaceCamera   = true,
    IslandPosition     = "top",
    IslandX            = 0.5,
    IslandY            = 0.1,
    HotkeysEnabled     = false,
    VisibilityKey      = "F6",
    PreviousKey        = "F7",
    ToggleKey          = "F8",
    NextKey            = "F9",
    AmoledBlack        = Color3.fromRGB(0, 0, 0),         -- Чистый глубокий AMOLED чёрный (#000000)
    GlassBorderColor    = Color3.fromRGB(255, 255, 255),   -- Тонкая рамка стекла
    GlassBorderTransp  = 0.86,                            -- Прозрачность рамки (очень тонкая и ненавязчивая)

    -- 2. ТЕКСТ И АКЦЕНТЫ
    TextColor          = Color3.fromRGB(255, 255, 255),   -- Основной цвет текста (белый)
    SubtextColor       = Color3.fromRGB(150, 150, 165),   -- Вторичный текст (автор, время)
    AccentColor        = Color3.fromRGB(225, 45, 45),     -- Фирменный неоновый акцент Yoxium (#e12d2d)
    ActiveGlow         = Color3.fromRGB(255, 70, 70),     -- Свечение кнопок при нажатии

    -- 3. РАЗМЕРЫ APPLE DYNAMIC ISLAND
    PillWidth          = 250,                             -- Ширина свернутого островка (Pill)
    PillHeight         = 36,                              -- Высота свернутого островка
    ExpandedWidth      = 370,                             -- Ширина раскрытого виджета
    ExpandedHeight     = 180,                             -- Высота раскрытого виджета (настоящие iOS 16/17 пропорции)

    -- 4. ВРАЩЕНИЕ ВИНИЛА
    VinylSpinSpeed     = 50,                              -- Скорость вращения (градусов/сек)

    -- 5. 3D CHAMS LYRICS В МИРЕ
    LyricsDistance     = 8.0,                             -- Дистанция спавна перед глазами (стады)
    SideOffset         = 4.2,                             -- Смещение влево / вправо
    HeightOffset       = 0.4,                             -- Высота над прицелом
    LetterFadeTime     = 1.5,                             -- Время кувырка и таяния букв на полу
    LetterBounce       = 0.6,                             -- Упругость отскока букв от пола
}

-- BEGIN EMBEDDED LUCIDE ICONS
-- Lucide 0.539.0: white 96x96 PNGs with transparency, stroke width 2.
-- Generated from the installed lucide-react package; no network requests needed.
--[[
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
]]
local LUCIDE_PNG = {
    ThumbsDown = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAABmJLR0QA/wD/AP+gvaeTAAAGLklEQVR4nO2dS8hVVRTH/yvF0tTSIqiMTCItsKAyH6UNLCyNRIUiEaJB0ZOIcBANFBuUWJMaRJOkkUVZIL5KhRKpbCCWiA9C89nEfFsmfv4a3C+Qz3vv2uecfc+917N/8I3O3uusvf57r3POvnvvT0okEolEVbFWGAVGSHpG0sOSxkq6XtKgVtyrAzgj6aCkvZJWSlphZgdCK0cVALhJ0hJJT0nqH9N2F9EjaamkBWZ22CscTQDgaUmfSLomls0u55SkeWa2olmhK2LcCXhD0jKl4F/MEEnfAK81K1R4BACzJX0Vw9ZlygVJsxqNhEJBA26WtFPS4CJ2KsBJSXfWeyYUTUGLlYIfwlBJC+tdyD0Cet949qm6bztZOS9ppJkdimINmI/PDmAmMCTKTVuA14CA+kOBWcDOgHi8HNPxTQHB7/i3oqICXGRnGLDLMbcyltPDgfPOzWZGuVmLiSVAr63ZjrkdsZye69zoFHBllJu1mMgCDHXMnexbJ+9b0HTn+noz+zen7a7FzC4JcB8ueRZmFgDoJ2maU2x1VrtVJc8IGK/a7GYjkLQmnzvVI48AXvr51cwO5nGmiuQRYIZzPaWfDGQSALhR0j1OsSRABrKOgBlqPn1xVNLm/O5Uj6wCePl/rZmdz+tMFQkWABgg6RGnWEo/GckyAqaozofERfRI+raYO9UjiwBe+tlsZkeKOFNFYgqQ0k8OggQARkka7RRLAuQgdAQ84Vz/U9LWgr5UklABvPSzyswyTd0margCAFertsSwGSn95CRkBEyVdFWT6+ckrY/jTvUIEcBLPxvN7FQMZ6pIiACPOddT+ilAUwGAsZJudWwkAQrgjQBv7n+Pme2K5UwV8QTw8n+cdS4VpqEAwDBJE536Kf0UpNkImKbm6z7PSPohrjvVo5kAXvrZYGZnYzpTReoKAFyhtPanFBqNgHGSbnDqro3sSyVpJICXfraZ2b7YzlSRRgKkr9+SuEQAoL/S2p/SqDcCbpfUbGn5MUk/tsad6lFPgJFOnS1p7U886glw2qmT9gM3AH9L1iXT9vUEOOYYeYAO3nTXZryFa0H7hPdJara7ZbCkDzI4VQmA4ZLedYr9Hmpsjbd3CvgaGNcte8EaUXSPWO++sDnA7oCYvdS3ft18Drwo6eMI7YvBKUnrJL1lZrtjGw8JciTqbtRu9CH2maQ/Wu1RIEMkzZb0M3BHLKPAKODzWPYC+DTTLvneYdVpLI8RCeA5altpy+I4tc0tmR1dWqKTIZyIEPy3S/a5B/B+2m3obD/gy5IdbkYhAYBnS/a3B3iliM8CBgBL8I8mKIPvC7RjFPB3ib4eJ6Dnu+uCzOycmc2XNEnt3/+1sUDd9yUNjOVIE86rdnbeGDNb5RXOPK0A3CVpnqQJkm7p/SvrW+BRM8u8DBK4X9Ivas00ymlJByTtkbRKtWMr45wJVCbUPuqacY7aQuE8tlcGpIzfgOlAGaOk8wDedAL0U067nrAAW4G2HL0W5djKSExxrufN/wsCyrxuZt4s8OULYMARp5dmfpcG7gMuOHY3tKJNXQVwtxOkHuDaHHZXBaQfb/PJ5Q/wqhOkLTlsdkXv75RnQCvy/yL5r52Lcti9/AAOOz11TkZ7XdH7OwJgtBOoC4C3Sq+vzdWOTQBv1FUD4HknUNsz2gvp/R2zqbATngGTnetZ8/87Srk/HGCP01vnZrA1PiD1dEzvbzvAdQEBG5HBXkju90ZcdQAmO8Ham8FWV/b+dj8Dmp0/KknbMtgKmfNZmMFeKbRbAG/q1zsKWFKt90t63Cm2wcw2BXlVIu0WwNtjFnr8/cJIZaoFMMnJ2fsDbEwIyP3rymhP10Ht/xB43OvYCFlG+VBZbeo68P/1x7ImdVPvLwrwoRPACzT4MQZYGyDAg2W3qasg7Dfb48C4PvUmBtT7rl3t6iqAzQHBPA28QG0Teer9MQGmBgTzf7YDiwPKpd6fBeCLDCKEMKndbeoqqE3M7Y8U/NT780BtdcSJCAKk3p8Xam83fxUIfjrBvSjAGGBb6v1tBBgIvAeczRD8dIRObIDbgI+Ak07wjwLeCe+JvACDgCepTV1sBA4B//QKs5yIOygTiUQikSiD/wBoNYX6rJi6vwAAAABJRU5ErkJggg==",
    HeartFilled = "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",
    Heart = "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",
    Play = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAABmJLR0QA/wD/AP+gvaeTAAAEUElEQVR4nO2dv48WRRjHn4GEhBh+HIkxcA1qIX+ClSdGTTCh4aAhgR40Uho7GxNbo4k/qKSlwMQCW6XShMRSuHBSgFE0OeU1GH4cH4vZhVXOm3dmd2dmZ55Psskl9+7uM/N5797vOzs7K6IoiqIoiqIoSm2YMQ8O7BKRkyLyiojsbzYjIqvN9q2IfGGM+XPMOqoD2At8DvyFmxnwKfBc6rqLAFgCfp6j4//LXeBDYEfqNkwW4C3gQUDnd7kBHAdG/fdYHMDBATq/y/fAi6nbNQmAReDXATu/ZR37WfJ06jZmDXB2hM7vsga8A2xL3dbsAHYzX9oZgivAG6nbnBXAmTk6bgVYBnY12zLwQw8RF9DYagHOOzrrKrB7g/22AqeA3wMl/A28DzyVot3ZAFx2dNQRx/57gI+B+4Ei6o6t2A/IzXji3f8/xzkAXAyUALXGVlevBBzvMLAaKOEhcA54Zoy2ZsnQAppjbsfGzlmgiHpi6xgCOsdebN7RDwNFlB9bxxTQOccS/WLrV8DzQ9SSHTEENOfZApwkfMjjHiWOtsYS0DnfQtORobH1JlZkGbE1toDOeTW2iqQT0Dl/3bE1tYCmhnpjaw4COrXUF1tzEtCp6SVqia05CmjqGiq27kzVhrnIVUCnvrJja+4CWoAXKDG2TkVAC6XF1qkJEPlXbL0dKGIGvEcOsXWKAlooIbZOWUAL/WPrl8BiquInL0BkkNj6G/BaisKLENCCnSTwEWGx9QHwZuyCixLQQnhsXQdej1lokQJasJPIfvKU8AuwL1aBRQsQEQG2YWcA+sTWs7GKK15AC36x9Q6wJ0ZR1QhowcbWlTkknIlRTHUCRB4N8rkknHcdZ0uMYkvEGLMmIu86Xuacwd17iNX1LjfG5DmMOwDYea9rm7zkD2PMwmbH0L+AxKiAfrzq+P2q6wAqIBBsxPzA8TIVMAbAkoh8JyKuC/ffxCimmhiK3xexGXatjNGLKl4AYRO/PotVXNECgKPAdY+OBzsYtzdWgUUKwE7+/dqz48EOR8e7MFOaAPrdtXkfOBW74CIE8PiS5K2AjqfZz/W9YJTCJy+A/rdAXSDWBZgNip+sAPpPS/kROJS6EZMTQEn3E0xNAP2mJq6jUxPDIDxWtujk3MD6dHp6orr6xspprOKYowCGubN+GgtC5SSAEmKlLzkIoKRY6UtqAZQWK31JJYBSY6UvsQVQeqz0JZYAaomVvsQQQE2x0pcxBVBjrPRlDAHUHCt9GVoAtcdKXxh24VaNlb7gXrp42bG/Ll3cB9yLd68AT0zRRhfvHgbg7Tk6awU4hv0StdD8rMvXDwGwg/BFL3wpP1aGgH0O2JjUEytDAPZh50MOjT7EZ16AlwlPMhtRZ6zsA3B6AAl1x8q+YG9i1kcZpoTHD/OcZyxnBnxCpbFy7MfZ7hSREyJyUESebTYjItea7ZKInDPG3B6zDkVRFEVRFEVRlJz4BzzRkXDCmmTfAAAAAElFTkSuQmCC",
    Pause = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAABmJLR0QA/wD/AP+gvaeTAAACFUlEQVR4nO3dMU7cQBiG4X9IhISExCkSKiQOwVkiJR1QRFwCaCi4B0JCHCIFqUiVHCG72lTRR7FLg8R4vB7vN4b3qe3xP3pla6udCAAAAAAYSNK+pEtJPyXN1d98de+FpIO3Ns9oJG1JOpG0WGOTr/kv6UrS9tTnGdVqs7cVN/rSnaStqc4zOkmnI2722fFU58lJQxeQtB8RPyJiZ/g4Wf8i4jCl9DilebrUeI2+xfibjdUzvhZc19o8WTUCHFVYo+azWpsnq8YnaBYRu0PXKfQ3pbQ3pXm61Aig7ANS6vWMoeu1Nk+Xdn5KvVMEMCOAGQHMCGBGADMCmBHAjABmBDAjgBkBzAhgRgAzApgRwIwAZgQwI4AZAcwIYEYAMwKYEcCMAGYEMCOAGQHMCGBGADMCmBHAjABmBDAjgBkBzAhgRgAzApgRwIwAZgQwI4AZAcwIYEYAMwKYEcCMAGYEMCOAGQHMCGBGADMCmBHAjABmBDAjgBkBzAhgRgAzAph9rLDGPDIHJnT9/35Ps4JrWpsnq8Yb8KfCGqV+F1zT2jxZNQLcV1ij1F3BNa3Nk1XjCJODWB4b9WHoWh0WsTw26teU5uky+A1IKT1ExPXQdQqclWy2tXk2QtK2lsf7jeVG/Y4ybGqejZCUJH3ReieWvmYh6buk3p+T1ubZGEmfJZ1LepA0W2OTs9W955I+vbV5AAAAAOAJwENTyN0dl/IAAAAASUVORK5CYII=",
    SkipBack = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAABmJLR0QA/wD/AP+gvaeTAAAD0ElEQVR4nO2dO2sUURiGvxEJgmKyabwQwRTmJ9hF8VbZJqVpbEIIamcnlv4AY6M2VlqsIv4CsRIvEBvBBCxjRGJigk2ij8VMcDQ7l905cy4z3wMLgdmc753v3bw5O3M4I6IoiqIoiqIoiqIoiqIoKYAJoAv8SF5dYMK1rroBhoEbwBPgPbAJfAPeAc+AOeBw3SImgDX2stZUE4CTwELS8CK2gPvAkbrEdHOKd2sp6ghgCLhesvH/swpcqkPURk7RDeMFHQFcBpYHaHyaHWDOtLBcjBZzADAGPKrY+DS/MPmX0FQDgAPALeCnwebv8gU4bkpo4wwALgAfa2h8mnumxDbGAMzHTR6bwHCRpn02Ttw1JHEjIp9E5MoAQ3wQkSkRGUle0yKyXPA7h0RkZoBa/1Jkc+UCNUO12c068bR0f49xOyXGfWLiBII0ABgHng/Y+N/EUXW0oMZ0wThvTJxIUAZQ7csUxP+cL5as1SkYa83ECQVjANVmN1vAbWCoz5r19icEA6g+u3kBjA1Yu70GYDFucjS00wAcxE2GjnYZgMO4ydDTDgPwIG4ydDXfADyJmwxtzTUAz+ImQ2PzDMDTuMnQ2iwD8DhuMvQ2wwACiJsM3WEbQEBxk6E/XAMILG4yziE8A4AT1Hyp2BbBGQCcIb5pPQhO46YXQRkAzAPbAzQ+886Ua4IxADhHvHCpX5zMbsoShAHAMfqPnUVgsvIJ1EwoBjzso/Hexk0vvDcAGCGeMpbB67jpRdX+2PiUzYjIwYL3LInI1SiKXlnQ4xU2DDhbcHxJRE5HUbRuQYt32FgZN15w/GZbmy8iEhW9oSjHoijKHQP4LvFyviw6IRtQtT+tWBvqMzYM+Fxw/LwFDd7igwF3gI4FHV5iw4CXBcdPichrAvjW6wT9IpZP1f5YKQA8KGkA6KUI8wXQi3HuC6CXo90XIN5bQW/IuCwATAIrA5gAekvSTAH0prwfBdBlKe4LoAuzHBf4W0eXJjopsLdeULHUOAOSmsHEUiMNSNX2PpYabUBKg7ex1AoDEh1exlJrDEjp8SqWWmdASpcXsdRaAxJtzmOp1Qbsgm7W4QfodjXuwe6GTaMFY7Vrw6Y06JZlfkB9m/aNlhi3vZv2paH6LrmLwFTS9FHiT34ZU+dNiA/egF3wcOPWMqJzMdAX62Bn6+IFU2IbZ4CIkVjKYwXdvLscmI+lHUxe9EMf4NAP28CsaWH6CJNyrFLHXTja+xCfuyWN2KTOh/gkgtr8GKtrwGPgLXEcf01+fgrMUvdjrBRFURRFURRFURRFUZTG8AdpLhA5z9Yf9AAAAABJRU5ErkJggg==",
    SkipForward = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAABmJLR0QA/wD/AP+gvaeTAAAD5UlEQVR4nO2dPWvWUBiGnyMOgmg/FgsqVJD+BadqRZ1sJ+3sqrXo7CJO/gIX6eYgfiAq/gOdhCoouNS2TuJXbW2rXdReDkkl1jfvyZucJOckzwWFF5qc+8m5k5uc5JAjoiiKoiiKoiiKoiiKoigZAPqAKeAR8BJYAtbi33eBy0Bf3XWWDTACPIiPfS3+PVKm4BAwA3zHzjpwAxguraAaiTt/ucNxL5diAnAMeJ+h47ezAVwDdjkvqkbisz2NB67FpoFfOTo/yTxw2mlhNQKsdjnWVZdCxx10fpInwCFnBdaE7SBdiewHPjns/C02gKsEHEtVGXCzhM5PsgCMOym2Yko3AOgn292OC4KLJdsB2fbfkUHjnIjstmwzLyKTItIvIgPx79cZ2t7OuIi8IfBYcgpw32LyHNDfYb+dRAOxbzmvhiDulopeAVkEXlg0zlj2HwJuAZs5jXiMx7FUhQErFo3/zv6UdkaBVzlN8HYQV4UBzgQoHkve3S0FZUCizaKx5M3dUpAGJNoOPpaCNiBuP+hYCt6AhE6QsdQYAxJ6QcVS4wyINYOJpUYakND2PpYabUCiBm9jqRUGxHV4GUutMSBRj1ex1DoDEnV5EUutNSCurfZYarUBW+DmkffBnNpqwBYUi6Ul4GQOTTUgCcVi6SdwsUc9NaAT5I+l38CpHnTUgG6QL5Y+AEMZ21cDbJAvlmYytq0GZIXeYukHMJChTTWgV4hiaS6DCdMZ2irUP1kmZjUOY8wzETki0YSyboyVXUsrDRARMcasiMgVy2bDpddh28B2GRljrG34CjAoIl+7bLJijBm0tFGof1p7BcRsWv5f+snVdgNsA66FsgtorQFx/Fy3bLZYdh2tNAAYFZHnInLYsunTCsrpTpPGAehArB7QRxH1gT6Mqwf0cXQ9UPyFzPke9dSALSj2SvILcCKHphqAm5fyB3Jqt9cAdFqKTsxqnQHo1MR6DMCDuEmpq/kG4EncpNTWXAPwLG5SamyeAXgaNym1NssAPI6blHqbYQABxE1K3WEbQEBxk1J/uAYQWNykHEN4BhBo3HQiKAMIPG46UYUB+sGmLlRhwKxFQz9ZVrIB9ywab+kwewD9aJ8zAy5l7KyzwGD8N0mxuAnms5VVGLCH6Jv4VeDN3U1WbAdk2986M84Ysy4it51Um86iiEwYYyaMMe9K1goPoo93fyzhjA8qbjpR9AroRWiMaNqGK4KLm05UZkAsNoUu4PAPVLWAQ0LwKLqEyV+ocgmThOg+okV81jN0/Bq6iE9p4nuBC8BDohHzZ6JLcha4QzSG0GWsFEVRFEVRFEVRFEVRFEVE/gCgCfaRjKOF/QAAAABJRU5ErkJggg==",
    Disc = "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",
    Music = "iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAAABmJLR0QA/wD/AP+gvaeTAAAFBklEQVR4nO2cT2sdVRjGfycpJmKouJAmUVAXCu1VW9zYpa00VhBFxC+gXSgxtHUnLopU0A9graB+BQX/rFqwLrQFcWPSqFWQNrXWlW1SMSno42ImJCm5c87cM3fOTO77g5CQmfu+z7zPnXPeO3PmgmEYhmEYhmEYg4ZLLaCNSBoCHgA6wK51v+8HtgGngTeccxd8scyAAgoKvRO43fPyv4C9PhPMAKILXcQnzrkXinYYKAP6WOhuLDrn7izaYcsaIGmSjUXuAHuAO+rU4ZwrrPG2uoT0i6YUuldaY0DbC92NRhmQYIxOTiMMkPQQ8C4wRXve0f8APwKPxQRJbkBe/HPAXam1dGG10PPA+XW/f3PO/SdJMcGTGwC8QzOKX1jofiVN3oZKug5srzFlpYX2nQG+NrQJBkSdwgXcBH5lY5HngZ+cc/9WlSTWgCYMQbHUUuh+0SYDWl3obrTBgOeoYTJMRePnAN8YmppY/UPVyjHKYgYkxgxIjBmQGDMgMWZAYsyAxJgBiTEDEmMGJMYMSIwZkBgzIDFmQGLMgMSYAYkxAxJjBiTGDEiMGZAYMyAxZkBizIDEtGFhVi1IGgH2Ac+SPRiyA7g333wZ+BOYAz4HvnLOraTQWTnyUEP+SUkfSFr0aVnHdUknJU2k1h9NqgOQNCrpbUl/lyj8rdyI1T+QQ5CkCeBT4PHIUNGPUw2cAZJ2A18C96TWAgO2OFfSOPAda5Nr37HFuTmSRsmGndqKH8LAGAC8CexNLeJWqjy9e+qj6xiClD1lf4GwSXMW+IjsO38u5v+7DzgAHAIeLpO77883qAV9dK7Px7KkV5U9rd8tzpCkaUkroQdahf5uYhrRRwfoHJH/zbEsaV+JmPsVaEKs/m4CJiSdCxEQSwVanw5I80oPcafr0L9Z4t2SLkfUtBQV6H3fk+IHFQw7BXGHJc3G6i+VWFkf/QUN+RATSMez/cNenr7MH439uDdJawQboIb20QGMe7afjoh9KuK1QLkzoJF9dACTnu0LEbEv+ncpJsgAZX300cCYs8BhslN/LP/pAEfIPgdsJXz1q2YSVov7aEk/e1Lsiojd8cRejNXf+j5a0hlPisMRsV/3xD4bq7/1fbT8beispOEe4g5LmvPEfi9Wf+P76IA8B305JE33EHcmIO5UrH4kfe1JMhMR+4jvCCrQP6Ls2lMRK5L2l4j5pPxD6DVJt8XqD5nEdkbE9k1iVV2MO+nLkxf0NRUMR8rO2hmFzV8nqtCOpCVPorGI2GO+o6joGCYUcOEvZ1bZmdnJ9Y3lfx+Vf8xfZUnZVYNKxPfTgO2e2JV9QZOk44HFq4JjVelufx+9lmtU0tkqquvhG2U3p4II6V7+8Gw/EJpsE57ybD8fEXsDzrll4HniLj34uAK8WGbVXIgB857th9RjHw285Nnt+7Jxi3DOXQWeIbtFWjULwEHn3JVKo6rtffTmue+Wv70uw7eqatLdRGy7++juGkYlvaXw7mgzliQdU4kxv1ex7e2j/cc2oezTvu9Ntp5rkk5I2hGbP2jJhLK1lL8QtqxjjuxO0Sk2LuuYAl7Gf4cK4AbwYD5m14Kys+0J1pbVjLNxWc1VsqbgM+CMc+5mXdpWBbazj94qqKF99EAhaVzSpT4W/3dld9+Mbkh6VNJCH4p/SdIjqY+vFahNffRWRW3qo7cyStxHt50ql6c3u482DMMwDMMwDMNoCP8DeQkLh4qtwboAAAAASUVORK5CYII=",
}
-- END EMBEDDED LUCIDE ICONS

-- getcustomasset/getsynasset are supplied by the script environment.
local customAsset = getcustomasset or getsynasset
if type(writefile) ~= "function" or type(customAsset) ~= "function" then
    warn("[YOXIUM] Lucide icons require writefile and getcustomasset (or getsynasset).")
    return
end

local BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local function decodeBase64(encoded)
    local result = {}
    for i = 1, #encoded, 4 do
        local a = BASE64_ALPHABET:find(encoded:sub(i, i), 1, true) - 1
        local b = BASE64_ALPHABET:find(encoded:sub(i + 1, i + 1), 1, true) - 1
        local c = BASE64_ALPHABET:find(encoded:sub(i + 2, i + 2), 1, true)
        local d = BASE64_ALPHABET:find(encoded:sub(i + 3, i + 3), 1, true)
        local value = a * 262144 + b * 4096 + (c and c - 1 or 0) * 64 + (d and d - 1 or 0)
        result[#result + 1] = string.char(math.floor(value / 65536))
        if c then result[#result + 1] = string.char(math.floor(value / 256) % 256) end
        if d then result[#result + 1] = string.char(value % 256) end
    end
    return table.concat(result)
end

local LUCIDE_ICONS = {}
for name, encoded in pairs(LUCIDE_PNG) do
    local ok, asset = pcall(function()
        -- Versioned names keep these files separate from the album cover cache.
        local path = "yoxium_lucide_0539_" .. name .. ".png"
        local bytes = decodeBase64(encoded)
        if type(isfile) ~= "function" or type(readfile) ~= "function"
            or not isfile(path) or readfile(path) ~= bytes then
            writefile(path, bytes)
        end
        return customAsset(path)
    end)
    if not ok or type(asset) ~= "string" or asset == "" then
        warn("[YOXIUM] Failed to load Lucide icon " .. name .. ": " .. tostring(asset))
        return
    end
    LUCIDE_ICONS[name] = asset
end

-- Папка для 3D букв в мире
local container = workspace:FindFirstChild("YoxiumWorldLyrics")
if not container then
    container = Instance.new("Folder")
    container.Name = "YoxiumWorldLyrics"
    container.Parent = workspace
end

-- =========================================================================
-- СЕТЕВЫЕ ЗАПРОСЫ
-- =========================================================================
local function sendGet(url)
    local req = (syn and syn.request) or (http and http.request) or http_request or request
    if req then
        local ok, res = pcall(function()
            return req({ Url = url, Method = "GET" })
        end)
        if ok and res and res.StatusCode == 200 then
            return res.Body
        end
    elseif game.HttpGet then
        local ok, body = pcall(function()
            return game:HttpGet(url)
        end)
        if ok and body then return body end
    end
    return nil
end

local function apiAction(action)
    task.spawn(function()
        sendGet(API_BASE .. "/api/" .. action)
    end)
end

-- Загрузка обложки через getcustomasset + кэш
local cachedCoverUrl = ""
local cachedAssetId = nil
local cachedCoverPath = nil

local function loadCoverAsset(url)
    if not url or url == "" then return nil end
    if url == cachedCoverUrl and cachedAssetId then
        return cachedAssetId
    end
    cachedAssetId = nil

    if (writefile and customAsset) then
        local ok, bytes = pcall(function()
            return sendGet(url)
        end)
        if ok and bytes and #bytes > 150 then
            pcall(function()
                local path = "yoxium_cover_" .. HttpService:GenerateGUID(false) .. ".png"
                writefile(path, bytes)
                local asset = customAsset(path)
                local previousPath = cachedCoverPath
                cachedCoverPath = path
                cachedAssetId = asset
                if previousPath and type(delfile) == "function" then task.delay(5, function() pcall(delfile, previousPath) end) end
                cachedCoverUrl = url
            end)
            if cachedAssetId then return cachedAssetId end
        end
    end
    cachedCoverUrl, cachedAssetId = url, url
    return url
end

local function formatTime(seconds)
    seconds = math.max(0, math.floor(seconds or 0))
    local m = math.floor(seconds / 60)
    local s = seconds % 60
    return string.format("%d:%02d", m, s)
end

-- =========================================================================
-- ЧАСТЬ 1: APPLE DYNAMIC ISLAND (AMOLED PURE BLACK)
-- =========================================================================
local guiTarget = (gethui and gethui()) or CoreGui or LocalPlayer:WaitForChild("PlayerGui")
local connections = {}
local glassBlurEffect, glassBlurPart
local function connect(signal, callback)
    local connection = signal:Connect(callback)
    connections[#connections+1] = connection
    return connection
end
local previousGui = guiTarget:FindFirstChild("YoxiumAppleIsland")
if previousGui then previousGui:Destroy() end
local islandGui = Instance.new("ScreenGui")
islandGui.Name = "YoxiumAppleIsland"
islandGui.ResetOnSpawn = false
islandGui.IgnoreGuiInset = true
islandGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
islandGui.Parent = guiTarget
connect(islandGui.Destroying, function()
    for _, connection in ipairs(connections) do connection:Disconnect() end
    RunService:UnbindFromRenderStep("YoxiumIslandGlass")
    RunService:UnbindFromRenderStep("YoxiumWorldLyricsFollow")
    if glassBlurEffect then glassBlurEffect:Destroy() end
    if glassBlurPart then glassBlurPart:Destroy() end
    container:ClearAllChildren()
end)

-- Основное тело Dynamic Island
local island = Instance.new("Frame")
island.Name = "IslandBody"
island.AnchorPoint = Vector2.new(0.5, 0)
island.Position = UDim2.new(0.5, 0, 0, 16)
island.Size = UDim2.new(0, CONFIG.PillWidth, 0, CONFIG.PillHeight)
island.BackgroundColor3 = CONFIG.AmoledBlack -- Чистый AMOLED чёрный!
island.BackgroundTransparency = CONFIG.BackgroundTransparency          -- Непрозрачный глубокий чёрный
island.BorderSizePixel = 0
island.ClipsDescendants = true
island.Active = true
island.Parent = islandGui

local islandCorner = Instance.new("UICorner")
islandCorner.CornerRadius = UDim.new(0, CONFIG.PillHeight / 2) -- Идеальный Apple Pill
islandCorner.Parent = island

local islandStroke = Instance.new("UIStroke")
islandStroke.Thickness = 1.0
islandStroke.Color = CONFIG.GlassBorderColor
islandStroke.Transparency = CONFIG.GlassBorderTransp
islandStroke.Parent = island

-- Appearance uses the app's global style; glass only affects this widget.
local APPEARANCE = { style = "default", glassOpacity = 0.4, dynamicOpacity = 0.55, glassBlur = 20 }
local artwork = Instance.new("ImageLabel")
artwork.Name = "DynamicArtwork"
artwork.Size = UDim2.new(1, 0, 1, 0)
artwork.BackgroundTransparency = 1
artwork.ScaleType = Enum.ScaleType.Crop
artwork.Image = ""
artwork.Visible = false
artwork.Parent = island
local artworkCorner = Instance.new("UICorner")
artworkCorner.Parent = artwork

local function overlay(name, color, rotation, points)
    local frame = Instance.new("Frame")
    frame.Name = name
    frame.Size = UDim2.new(1, 0, 1, 0)
    frame.BackgroundColor3 = color
    frame.BorderSizePixel = 0
    frame.Visible = false
    frame.Parent = island
    local corner = Instance.new("UICorner")
    corner.Parent = frame
    local gradient = Instance.new("UIGradient")
    gradient.Rotation = rotation
    gradient.Transparency = NumberSequence.new(points)
    gradient.Parent = frame
    return frame, corner
end
local sideShade, sideCorner = overlay("SideVignette", Color3.new(0, 0, 0), 0, {
    NumberSequenceKeypoint.new(0, 0.2), NumberSequenceKeypoint.new(0.35, 1),
    NumberSequenceKeypoint.new(0.65, 1), NumberSequenceKeypoint.new(1, 0.2),
})
local verticalShade, verticalCorner = overlay("VerticalVignette", Color3.new(0, 0, 0), 90, {
    NumberSequenceKeypoint.new(0, 0.4), NumberSequenceKeypoint.new(0.5, 0.85), NumberSequenceKeypoint.new(1, 0.2),
})
local sheen, sheenCorner = overlay("GlassSheen", Color3.new(1, 1, 1), 90, {
    NumberSequenceKeypoint.new(0, 0.94), NumberSequenceKeypoint.new(0.55, 1), NumberSequenceKeypoint.new(1, 1),
})
local backgroundCorners = { artworkCorner, sideCorner, verticalCorner, sheenCorner }
local function updateBackgroundCorners()
    for _, corner in ipairs(backgroundCorners) do corner.CornerRadius = islandCorner.CornerRadius end
end
connect(islandCorner:GetPropertyChangedSignal("CornerRadius"), updateBackgroundCorners)
updateBackgroundCorners()
local function applyAppearance()
    local glass, dynamic = APPEARANCE.style == "glass", APPEARANCE.style == "dynamic"
    island.BackgroundColor3 = glass and Color3.fromRGB(18, 18, 18) or (dynamic and Color3.new(0, 0, 0) or CONFIG.AmoledBlack)
    island.BackgroundTransparency = glass and (1-APPEARANCE.glassOpacity) or (dynamic and 0 or CONFIG.BackgroundTransparency)
    artwork.Visible = dynamic and artwork.Image ~= ""
    artwork.ImageTransparency = 1-APPEARANCE.dynamicOpacity
    sideShade.Visible, verticalShade.Visible = artwork.Visible, artwork.Visible
    sheen.Visible = glass
end
local function applyRemoteAppearance(settings)
    if type(settings) ~= "table" then return end
    local changed = false
    if (settings.style == "default" or settings.style == "glass" or settings.style == "dynamic") and settings.style ~= APPEARANCE.style then
        APPEARANCE.style = settings.style; changed = true
    end
    for _, key in ipairs({ "glassOpacity", "dynamicOpacity", "glassBlur" }) do
        local value = settings[key]
        if type(value) == "number" and value == value and value ~= math.huge and value ~= -math.huge then
            value = math.clamp(value, 0, key == "glassBlur" and 40 or 1)
            if value ~= APPEARANCE[key] then APPEARANCE[key] = value; changed = true end
        end
    end
    if changed then applyAppearance() end
end

-- Project a nearly transparent Glass part onto the island. Depth of field
-- blurs the world in this region; the screen GUI and text stay sharp.
-- Technique: https://github.com/AtAltitude/BlurryGuiBackground
glassBlurEffect = Instance.new("DepthOfFieldEffect")
glassBlurEffect.Name = "YoxiumIslandGlass"
glassBlurEffect.Enabled = false
glassBlurEffect.FarIntensity = 0
glassBlurEffect.InFocusRadius = 0
glassBlurEffect.Parent = game:GetService("Lighting")
glassBlurPart = Instance.new("Part")
glassBlurPart.Name = "YoxiumGlassRegion"
glassBlurPart.Size = Vector3.new(0.01, 0.01, 0.01)
glassBlurPart.Anchored = true
glassBlurPart.CanCollide = false
glassBlurPart.CanTouch = false
glassBlurPart.CanQuery = false
glassBlurPart.Material = Enum.Material.Glass
glassBlurPart.Transparency = 1
glassBlurPart.Parent = workspace.CurrentCamera
local glassMesh = Instance.new("BlockMesh")
glassMesh.Parent = glassBlurPart

RunService:BindToRenderStep("YoxiumIslandGlass", Enum.RenderPriority.Camera.Value + 1, function()
    local camera = workspace.CurrentCamera
    local enabled = camera and islandGui.Parent and islandGui.Enabled and APPEARANCE.style == "glass" and APPEARANCE.glassBlur > 0
    glassBlurEffect.Enabled = enabled and true or false
    if not enabled then glassBlurPart.Transparency = 1; return end
    if glassBlurPart.Parent ~= camera then glassBlurPart.Parent = camera end
    local position, size = island.AbsolutePosition, island.AbsoluteSize
    local inset = math.min(9, size.Y / 4)
    if size.X <= inset * 2 or size.Y <= inset * 2 then glassBlurPart.Transparency = 1; return end
    local distance = 0.05 - camera.NearPlaneZ
    local forward = camera.CFrame.LookVector
    local function onPlane(x, y)
        local ray = camera:ViewportPointToRay(x, y, 1)
        local travel = (distance - (ray.Origin - camera.CFrame.Position):Dot(forward)) / ray.Direction:Dot(forward)
        return camera.CFrame:PointToObjectSpace(ray.Origin + ray.Direction * travel)
    end
    local a = onPlane(position.X + inset, position.Y + inset)
    local b = onPlane(position.X + size.X - inset, position.Y + size.Y - inset)
    glassBlurPart.CFrame = camera.CFrame
    glassMesh.Offset = (a + b) / 2
    glassMesh.Scale = Vector3.new(math.abs(b.X-a.X) / 0.01, math.abs(b.Y-a.Y) / 0.01, 1)
    glassBlurPart.Transparency = 1 - 1e-7
    glassBlurEffect.FocusDistance = 0.25 - camera.NearPlaneZ
    glassBlurEffect.NearIntensity = math.clamp(APPEARANCE.glassBlur / 40, 0, 1)
end)

local clientTrackId, clientLiked, clientCanLike = "", false, false
local likePending, likeDeadline, likeTarget = false, 0, false

-- ─────────────────────────────────────────────────────────────────────────
-- СВЕРНУТЫЙ ОСТРОВОК (COLLAPSED PILL)
-- ─────────────────────────────────────────────────────────────────────────
local pillContainer = Instance.new("CanvasGroup")
pillContainer.Name = "PillContent"
pillContainer.Size = UDim2.new(1, 0, 1, 0)
pillContainer.BackgroundTransparency = 1
pillContainer.Parent = island

-- Маленький круглый винил
local pillVinyl = Instance.new("ImageLabel")
pillVinyl.Name = "PillVinyl"
pillVinyl.Size = UDim2.new(0, 24, 0, 24)
pillVinyl.Position = UDim2.new(0, 6, 0.5, -12)
pillVinyl.BackgroundColor3 = Color3.fromRGB(15, 15, 18)
pillVinyl.Image = LUCIDE_ICONS.Disc
pillVinyl.ImageColor3 = CONFIG.SubtextColor
pillVinyl.Parent = pillContainer

local pillVinylCorner = Instance.new("UICorner")
pillVinylCorner.CornerRadius = UDim.new(1, 0)
pillVinylCorner.Parent = pillVinyl

-- Название трека в свернутом виде
local pillTitle = Instance.new("TextLabel")
pillTitle.Name = "PillTitle"
pillTitle.Size = UDim2.new(1, -72, 1, 0)
pillTitle.Position = UDim2.new(0, 36, 0, 0)
pillTitle.BackgroundTransparency = 1
pillTitle.Font = Enum.Font.BuilderSansBold
pillTitle.TextSize = 12
pillTitle.TextColor3 = CONFIG.TextColor
pillTitle.TextTruncate = Enum.TextTruncate.AtEnd
pillTitle.TextXAlignment = Enum.TextXAlignment.Left
pillTitle.Text = "offline rn"
pillTitle.Parent = pillContainer

local pillWave = Instance.new("TextLabel")
pillWave.Name = "WaveLabel"
pillWave.Size = UDim2.new(1, -72, 0, 10)
pillWave.Position = UDim2.new(0, 36, 0, 2)
pillWave.BackgroundTransparency = 1
pillWave.Font = Enum.Font.BuilderSansMedium
pillWave.TextSize = 9
pillWave.TextColor3 = CONFIG.AccentColor
pillWave.TextXAlignment = Enum.TextXAlignment.Left
pillWave.TextTruncate = Enum.TextTruncate.AtEnd
pillWave.Visible = false
pillWave.Parent = pillContainer

-- Микро-эквалайзер справа (3 столбика в iOS стиле)
local vizFrame = Instance.new("Frame")
vizFrame.Name = "PillViz"
vizFrame.Size = UDim2.new(0, 18, 0, 16)
vizFrame.Position = UDim2.new(1, -26, 0.5, -8)
vizFrame.BackgroundTransparency = 1
vizFrame.Parent = pillContainer

local vizBars = {}
for i = 1, 3 do
    local bar = Instance.new("Frame")
    bar.Size = UDim2.new(0, 3, 0, 4)
    bar.Position = UDim2.new(0, (i - 1) * 6, 1, -2)
    bar.AnchorPoint = Vector2.new(0, 1)
    bar.BackgroundColor3 = CONFIG.AccentColor
    bar.BorderSizePixel = 0
    bar.Parent = vizFrame

    local bc = Instance.new("UICorner")
    bc.CornerRadius = UDim.new(1, 0)
    bc.Parent = bar
    vizBars[i] = bar
end

-- ─────────────────────────────────────────────────────────────────────────
-- РАСКРЫТЫЙ ВИДЖЕТ (EXPANDED DYNAMIC ISLAND — APPLE iOS 16/17 STYLE)
-- ─────────────────────────────────────────────────────────────────────────
local cardContainer = Instance.new("CanvasGroup")
cardContainer.Name = "CardContent"
cardContainer.Size = UDim2.new(1, 0, 1, 0)
cardContainer.BackgroundTransparency = 1
cardContainer.Visible = false
cardContainer.GroupTransparency = 1
cardContainer.Parent = island

-- 1. Слева: Большой крутящийся круглый винил
local cardVinyl = Instance.new("ImageLabel")
cardVinyl.Name = "CardVinyl"
cardVinyl.Size = UDim2.new(0, 72, 0, 72)
cardVinyl.Position = UDim2.new(0, 16, 0, 18)
cardVinyl.BackgroundColor3 = Color3.fromRGB(15, 15, 18)
cardVinyl.Image = LUCIDE_ICONS.Disc
cardVinyl.ImageColor3 = CONFIG.SubtextColor
cardVinyl.Parent = cardContainer

local cardVinylCorner = Instance.new("UICorner")
cardVinylCorner.CornerRadius = UDim.new(1, 0) -- 50% круг
cardVinylCorner.Parent = cardVinyl

local cardVinylStroke = Instance.new("UIStroke")
cardVinylStroke.Thickness = 1.2
cardVinylStroke.Color = CONFIG.GlassBorderColor
cardVinylStroke.Transparency = 0.8
cardVinylStroke.Parent = cardVinyl

-- 2. Справа: Заголовок и автор трека
local cardTitle = Instance.new("TextLabel")
cardTitle.Name = "CardTitle"
cardTitle.Size = UDim2.new(1, -114, 0, 22)
cardTitle.Position = UDim2.new(0, 98, 0, 24)
cardTitle.BackgroundTransparency = 1
cardTitle.Font = Enum.Font.BuilderSansBold
cardTitle.TextSize = 16
cardTitle.TextColor3 = CONFIG.TextColor
cardTitle.TextTruncate = Enum.TextTruncate.AtEnd
cardTitle.TextXAlignment = Enum.TextXAlignment.Left
cardTitle.Text = "offline rn"
cardTitle.Parent = cardContainer

local cardArtist = Instance.new("TextLabel")
cardArtist.Name = "CardArtist"
cardArtist.Size = UDim2.new(1, -114, 0, 18)
cardArtist.Position = UDim2.new(0, 98, 0, 48)
cardArtist.BackgroundTransparency = 1
cardArtist.Font = Enum.Font.BuilderSansMedium
cardArtist.TextSize = 13
cardArtist.TextColor3 = CONFIG.SubtextColor
cardArtist.TextTruncate = Enum.TextTruncate.AtEnd
cardArtist.TextXAlignment = Enum.TextXAlignment.Left
cardArtist.Text = "waiting for yoxium..."
cardArtist.Parent = cardContainer

local cardWave = Instance.new("TextLabel")
cardWave.Name = "WaveLabel"
cardWave.Size = UDim2.new(1, -114, 0, 12)
cardWave.Position = UDim2.new(0, 98, 0, 9)
cardWave.BackgroundTransparency = 1
cardWave.Font = Enum.Font.BuilderSansMedium
cardWave.TextSize = 10
cardWave.TextColor3 = CONFIG.AccentColor
cardWave.TextXAlignment = Enum.TextXAlignment.Left
cardWave.TextTruncate = Enum.TextTruncate.AtEnd
cardWave.Visible = false
cardWave.Parent = cardContainer

local islandLyric = Instance.new("TextLabel")
islandLyric.Name = "IslandLyrics"
islandLyric.Size = UDim2.new(1, -32, 0, 20)
islandLyric.Position = UDim2.new(0, 16, 0, 74)
islandLyric.BackgroundTransparency = 1
islandLyric.Font = Enum.Font.BuilderSansMedium
islandLyric.TextSize = 12
islandLyric.TextColor3 = CONFIG.LyricsColor
islandLyric.TextTruncate = Enum.TextTruncate.AtEnd
islandLyric.Text = ""
islandLyric.Parent = cardContainer

-- 3. Тонкий Apple iOS прогресс-бар
local progressBg = Instance.new("Frame")
progressBg.Name = "ProgressBarBg"
progressBg.Size = UDim2.new(1, -32, 0, 4)
progressBg.Position = UDim2.new(0, 16, 1, -78)
progressBg.BackgroundColor3 = Color3.fromRGB(35, 35, 42)
progressBg.BorderSizePixel = 0
progressBg.Parent = cardContainer

local progressBgCorner = Instance.new("UICorner")
progressBgCorner.CornerRadius = UDim.new(1, 0)
progressBgCorner.Parent = progressBg

local progressFill = Instance.new("Frame")
progressFill.Name = "ProgressBarFill"
progressFill.Size = UDim2.new(0, 0, 1, 0)
progressFill.BackgroundColor3 = CONFIG.TextColor
progressFill.BorderSizePixel = 0
progressFill.Parent = progressBg

local progressFillCorner = Instance.new("UICorner")
progressFillCorner.CornerRadius = UDim.new(1, 0)
progressFillCorner.Parent = progressFill

-- Тайминги (слева пройденное, справа оставшееся)
local timeElapsed = Instance.new("TextLabel")
timeElapsed.Name = "TimeElapsed"
timeElapsed.Size = UDim2.new(0, 60, 0, 14)
timeElapsed.Position = UDim2.new(0, 16, 1, -70)
timeElapsed.BackgroundTransparency = 1
timeElapsed.Font = Enum.Font.BuilderSans
timeElapsed.TextSize = 10
timeElapsed.TextColor3 = CONFIG.SubtextColor
timeElapsed.TextXAlignment = Enum.TextXAlignment.Left
timeElapsed.Text = "0:00"
timeElapsed.Parent = cardContainer

local timeRemaining = Instance.new("TextLabel")
timeRemaining.Name = "TimeRemaining"
timeRemaining.Size = UDim2.new(0, 60, 0, 14)
timeRemaining.Position = UDim2.new(1, -76, 1, -70)
timeRemaining.BackgroundTransparency = 1
timeRemaining.Font = Enum.Font.BuilderSans
timeRemaining.TextSize = 10
timeRemaining.TextColor3 = CONFIG.SubtextColor
timeRemaining.TextXAlignment = Enum.TextXAlignment.Right
timeRemaining.Text = "-0:00"
timeRemaining.Parent = cardContainer

for _, label in ipairs({ pillTitle, pillWave, cardTitle, cardArtist, cardWave, islandLyric, timeElapsed, timeRemaining }) do
    label.TextStrokeColor3 = Color3.new(0, 0, 0)
    label.TextStrokeTransparency = 0.72
end

-- 4. Кнопки управления (С Lucide Icons)
local controlsFrame = Instance.new("Frame")
controlsFrame.Name = "ControlsRow"
controlsFrame.Size = UDim2.new(1, -32, 0, 42)
controlsFrame.Position = UDim2.new(0, 16, 1, -54)
controlsFrame.BackgroundTransparency = 1
controlsFrame.Parent = cardContainer

local function pressFeedback(button)
    local scale = button:FindFirstChildOfClass("UIScale")
    if not scale then scale = Instance.new("UIScale"); scale.Parent = button end
    scale.Scale = 0.86
    TweenService:Create(scale, TweenInfo.new(0.18, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), { Scale = 1 }):Play()
    local color = button.ImageColor3
    button.ImageColor3 = CONFIG.AccentColor
    TweenService:Create(button, TweenInfo.new(0.24, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { ImageColor3 = color }):Play()
end

-- Кнопка PREV (Lucide SkipBack)
local prevBtn = Instance.new("ImageButton")
prevBtn.Name = "PrevBtn"
prevBtn.Size = UDim2.new(0, 24, 0, 24)
prevBtn.Position = UDim2.new(0.5, -60, 0.5, -12)
prevBtn.BackgroundTransparency = 1
prevBtn.AutoButtonColor = false
prevBtn.Image = LUCIDE_ICONS.SkipBack
prevBtn.ImageColor3 = CONFIG.TextColor
prevBtn.Parent = controlsFrame

connect(prevBtn.MouseButton1Click, function()
    pressFeedback(prevBtn)
    apiAction("prev")
end)

-- Кнопка TOGGLE PLAY/PAUSE (Lucide Play / Pause)
local toggleBtn = Instance.new("ImageButton")
toggleBtn.Name = "ToggleBtn"
toggleBtn.Size = UDim2.new(0, 32, 0, 32)
toggleBtn.Position = UDim2.new(0.5, -16, 0.5, -16)
toggleBtn.BackgroundTransparency = 1
toggleBtn.AutoButtonColor = false
toggleBtn.Image = LUCIDE_ICONS.Play
toggleBtn.ImageColor3 = CONFIG.TextColor
toggleBtn.Parent = controlsFrame

connect(toggleBtn.MouseButton1Click, function()
    pressFeedback(toggleBtn)
    apiAction("toggle")
end)

-- Кнопка NEXT (Lucide SkipForward)
local nextBtn = Instance.new("ImageButton")
nextBtn.Name = "NextBtn"
nextBtn.Size = UDim2.new(0, 24, 0, 24)
nextBtn.Position = UDim2.new(0.5, 36, 0.5, -12)
nextBtn.BackgroundTransparency = 1
nextBtn.AutoButtonColor = false
nextBtn.Image = LUCIDE_ICONS.SkipForward
nextBtn.ImageColor3 = CONFIG.TextColor
nextBtn.Parent = controlsFrame

connect(nextBtn.MouseButton1Click, function()
    pressFeedback(nextBtn)
    apiAction("next")
end)

local likeBtn = Instance.new("ImageButton")
likeBtn.Name = "LikeBtn"
likeBtn.Size = UDim2.new(0, 22, 0, 22)
likeBtn.Position = UDim2.new(0, 0, 0.5, -11)
likeBtn.BackgroundTransparency = 1
likeBtn.AutoButtonColor = false
likeBtn.Image = LUCIDE_ICONS.Heart
likeBtn.ImageColor3 = CONFIG.SubtextColor
likeBtn.ImageTransparency = 0.6
likeBtn.Active = false
likeBtn.Parent = controlsFrame
local function updateLikeButton()
    local image = clientLiked and LUCIDE_ICONS.HeartFilled or LUCIDE_ICONS.Heart
    local color = clientLiked and CONFIG.AccentColor or CONFIG.SubtextColor
    local transparency = clientCanLike and (likePending and 0.35 or 0) or 0.6
    if likeBtn.Image ~= image then likeBtn.Image = image end
    if likeBtn.ImageColor3 ~= color then likeBtn.ImageColor3 = color end
    if likeBtn.ImageTransparency ~= transparency then likeBtn.ImageTransparency = transparency end
    likeBtn.Active = clientCanLike and not likePending
end
connect(likeBtn.MouseButton1Click, function()
    if not clientCanLike or likePending or clientTrackId == "" then return end
    local req = (syn and syn.request) or (http and http.request) or http_request or request
    if not req then return end
    pressFeedback(likeBtn)
    local trackId = clientTrackId
    likePending, likeDeadline, likeTarget = true, os.clock()+2, not clientLiked
    updateLikeButton()
    local desired = likeTarget
    task.spawn(function()
        local ok, response = pcall(req, { Url = API_BASE .. "/api/like", Method = "POST", Headers = { ["Content-Type"] = "application/json" }, Body = HttpService:JSONEncode({ trackId = trackId, liked = desired }) })
        if clientTrackId == trackId and (not ok or not response or response.StatusCode ~= 200) then
            likePending = false; updateLikeButton()
        end
    end)
end)
local clientCanDislike = false
local dislikePendingTrack = ""
local dislikeDeadline = 0
local dislikeBtn = Instance.new("ImageButton")
dislikeBtn.Name = "DislikeBtn"
dislikeBtn.Size = UDim2.new(0, 22, 0, 22)
dislikeBtn.Position = UDim2.new(1, -22, 0.5, -11)
dislikeBtn.BackgroundTransparency = 1
dislikeBtn.AutoButtonColor = false
dislikeBtn.Image = LUCIDE_ICONS.ThumbsDown
dislikeBtn.ImageColor3 = CONFIG.SubtextColor
dislikeBtn.Visible = false
dislikeBtn.Parent = controlsFrame
connect(dislikeBtn.MouseButton1Click, function()
    if not clientCanDislike or clientTrackId == "" or (dislikePendingTrack == clientTrackId and os.clock() < dislikeDeadline) then return end
    local req = (syn and syn.request) or (http and http.request) or http_request or request
    if not req then return end
    local trackId = clientTrackId
    dislikePendingTrack, dislikeDeadline = trackId, os.clock() + 2
    dislikeBtn.ImageTransparency, dislikeBtn.Active = 0.45, false
    pressFeedback(dislikeBtn)
    task.spawn(function()
        local ok, response = pcall(req, { Url = API_BASE .. "/api/dislike", Method = "POST", Headers = { ["Content-Type"] = "application/json" }, Body = HttpService:JSONEncode({ trackId = trackId }) })
        if dislikePendingTrack == trackId and (not ok or not response or response.StatusCode ~= 200) then
            dislikeDeadline = 0
            if clientTrackId == trackId then dislikeBtn.ImageTransparency, dislikeBtn.Active = 0, clientCanDislike end
        end
    end)
end)

for _, content in ipairs({pillContainer, cardContainer}) do
    content.ZIndex = 2
    for _, item in ipairs(content:GetDescendants()) do if item:IsA("GuiObject") then item.ZIndex = 2 end end
end

-- ─────────────────────────────────────────────────────────────────────────
-- ПЛАВНАЯ АНИМАЦИЯ РАСКРЫТИЯ (APPLE SPRING / QUAD)
-- ─────────────────────────────────────────────────────────────────────────
local isExpanded = false
local dragging = false
local positionPendingUntil = 0
local function applyIslandPosition()
    if dragging then return end
    if CONFIG.IslandPosition == "bottom" then
        island.AnchorPoint = Vector2.new(0.5, 1)
        island.Position = UDim2.new(0.5, 0, 1, -16)
    elseif CONFIG.IslandPosition == "custom" then
        island.AnchorPoint = Vector2.new(0.5, 0.5)
        local view = workspace.CurrentCamera.ViewportSize
        local size = island.AbsoluteSize
        local halfX = math.min(size.X / (2 * view.X), 0.5)
        local halfY = math.min(size.Y / (2 * view.Y), 0.5)
        island.Position = UDim2.new(math.clamp(CONFIG.IslandX, halfX, 1-halfX), 0, math.clamp(CONFIG.IslandY, halfY, 1-halfY), 0)
    else
        island.AnchorPoint = Vector2.new(0.5, 0)
        island.Position = UDim2.new(0.5, 0, 0, 16)
    end
end


local transitionId, hoverId = 0, 0
local sizeTween, cornerTween, contentTween
local function setIslandExpanded(expanded)
    if isExpanded == expanded or dragging then return end
    isExpanded = expanded
    transitionId = transitionId + 1
    local id = transitionId
    if sizeTween then sizeTween:Cancel() end
    if cornerTween then cornerTween:Cancel() end
    if contentTween then contentTween:Cancel() end
    local outgoing = expanded and pillContainer or cardContainer
    local incoming = expanded and cardContainer or pillContainer
    outgoing.Visible = true
    incoming.Visible = false
    incoming.GroupTransparency = 1
    contentTween = TweenService:Create(outgoing, TweenInfo.new(0.09, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { GroupTransparency = 1 })
    contentTween:Play()
    task.delay(0.09, function()
        if id ~= transitionId or not islandGui.Parent then return end
        outgoing.Visible = false
        incoming.Visible = true
        local duration = 0.25
        sizeTween = TweenService:Create(island, TweenInfo.new(duration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
            Size = UDim2.new(0, expanded and CONFIG.ExpandedWidth or CONFIG.PillWidth, 0, expanded and CONFIG.ExpandedHeight or CONFIG.PillHeight)
        })
        cornerTween = TweenService:Create(islandCorner, TweenInfo.new(duration, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
            CornerRadius = UDim.new(0, expanded and 28 or CONFIG.PillHeight / 2)
        })
        sizeTween:Play()
        cornerTween:Play()
        task.delay(0.14, function()
            if id ~= transitionId or not islandGui.Parent then return end
            contentTween = TweenService:Create(incoming, TweenInfo.new(0.12, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), { GroupTransparency = 0 })
            contentTween:Play()
        end)
    end)
end

connect(island.MouseEnter, function()
    hoverId = hoverId + 1
    setIslandExpanded(true)
end)
connect(island.MouseLeave, function()
    hoverId = hoverId + 1
    local id = hoverId
    task.delay(0.2, function()
        if id ~= hoverId or not islandGui.Parent then return end
        local mouse, pos, size = UserInputService:GetMouseLocation(), island.AbsolutePosition, island.AbsoluteSize
        if mouse.X < pos.X or mouse.X > pos.X+size.X or mouse.Y < pos.Y or mouse.Y > pos.Y+size.Y then setIslandExpanded(false) end
    end)
end)

-- Hold the island header to move it; playback buttons keep their normal clicks.
local dragToken = 0
local dragInput, dragStart, dragOrigin
connect(UserInputService.InputBegan, function(input, processed)
    local kind = input.UserInputType
    if kind == Enum.UserInputType.MouseButton1 or kind == Enum.UserInputType.Touch then
        if not islandGui.Enabled then return end
        local point = Vector2.new(input.Position.X, input.Position.Y)
        local pos, size = island.AbsolutePosition, island.AbsoluteSize
        if point.X < pos.X or point.X > pos.X+size.X or point.Y < pos.Y or point.Y > pos.Y+size.Y then return end
        if isExpanded and point.Y >= controlsFrame.AbsolutePosition.Y then return end
        dragToken = dragToken + 1
        local token = dragToken
        dragInput, dragStart, dragOrigin = input, point, pos + size / 2
        task.delay(0.35, function()
            if token ~= dragToken or not dragInput then return end
            dragging = true
            local view = workspace.CurrentCamera.ViewportSize
            CONFIG.IslandPosition = "custom"
            CONFIG.IslandX = dragOrigin.X / view.X
            CONFIG.IslandY = dragOrigin.Y / view.Y
            island.AnchorPoint = Vector2.new(0.5, 0.5)
            island.Position = UDim2.new(0, dragOrigin.X, 0, dragOrigin.Y)
        end)
        return
    end
    if processed or UserInputService:GetFocusedTextBox() or not CONFIG.HotkeysEnabled then return end
    local key = input.KeyCode.Name
    if key == CONFIG.VisibilityKey then islandGui.Enabled = not islandGui.Enabled
    elseif key == CONFIG.PreviousKey then apiAction("prev")
    elseif key == CONFIG.ToggleKey then apiAction("toggle")
    elseif key == CONFIG.NextKey then apiAction("next") end
end)
connect(UserInputService.InputChanged, function(input)
    if not dragInput then return end
    if input.UserInputType ~= Enum.UserInputType.MouseMovement and input ~= dragInput then return end
    local point = Vector2.new(input.Position.X, input.Position.Y)
    if not dragging then
        if (point-dragStart).Magnitude > 8 then dragToken = dragToken+1; dragInput = nil end
        return
    end
    local view, size = workspace.CurrentCamera.ViewportSize, island.AbsoluteSize
    local halfX, halfY = math.min(size.X/2,view.X/2), math.min(size.Y/2,view.Y/2)
    local center = dragOrigin + point - dragStart
    CONFIG.IslandPosition = "custom"
    CONFIG.IslandX = math.clamp(center.X, halfX, view.X-halfX) / view.X
    CONFIG.IslandY = math.clamp(center.Y, halfY, view.Y-halfY) / view.Y
    island.Position = UDim2.new(CONFIG.IslandX, 0, CONFIG.IslandY, 0)
end)
connect(UserInputService.InputEnded, function(input)
    if input ~= dragInput then return end
    dragToken = dragToken + 1
    dragInput = nil
    if not dragging then return end
    dragging = false
    positionPendingUntil = os.clock() + 1
    local position = { x = CONFIG.IslandX, y = CONFIG.IslandY }
    task.spawn(function()
        local req = (syn and syn.request) or (http and http.request) or http_request or request
        if req then
            pcall(req, { Url = API_BASE .. "/api/roblox/position", Method = "POST", Headers = { ["Content-Type"] = "application/json" }, Body = HttpService:JSONEncode(position) })
        end
    end)
end)
connect(workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"), applyIslandPosition)
connect(island:GetPropertyChangedSignal("AbsoluteSize"), applyIslandPosition)

-- =========================================================================
-- ЧАСТЬ 2: 3D CHAMS WORLD LYRICS (ЧИСТЫЙ ТЕКСТ В МИРЕ)
-- =========================================================================
local activeLine = nil
local isLeft = true
local lastLineText = ""

local function getLyricPosition(sideIsLeft)
    Camera = workspace.CurrentCamera or Camera
    local camCF = Camera.CFrame
    local offsetX = sideIsLeft and -CONFIG.SideOffset or CONFIG.SideOffset
    local char = LocalPlayer.Character
    local root = char and char:FindFirstChild("HumanoidRootPart")
    if CONFIG.LyricsFollowPlayer and root then
        return root.Position + camCF.RightVector * offsetX
            + camCF.LookVector * CONFIG.LyricsDistance
            + Vector3.new(0, 2.5 + CONFIG.HeightOffset, 0)
    end
    local dist = CONFIG.LyricsDistance

    local head = char and char:FindFirstChild("Head")
    if head then
        local camToHead = (head.Position - camCF.Position).Magnitude
        if camToHead > 1.5 then
            dist = camToHead + CONFIG.LyricsDistance
        end
    end

    return camCF:PointToWorldSpace(Vector3.new(offsetX, CONFIG.HeightOffset, -dist))
end

local function getSpawnCFrame(sideIsLeft)
    local spawnPos = getLyricPosition(sideIsLeft)
    return CFrame.lookAt(spawnPos, Camera.CFrame.Position)
end

RunService:BindToRenderStep("YoxiumWorldLyricsFollow", Enum.RenderPriority.Camera.Value + 2, function()
    if not activeLine or not activeLine.part or not activeLine.part.Parent then return end
    if not CONFIG.LyricsFollowPlayer and not CONFIG.LyricsFaceCamera then return end
    Camera = workspace.CurrentCamera or Camera
    local position = CONFIG.LyricsFollowPlayer and getLyricPosition(activeLine.sideIsLeft) or activeLine.part.Position
    local cf = CONFIG.LyricsFaceCamera and CFrame.lookAt(position, Camera.CFrame.Position)
        or CFrame.new(position) * (activeLine.cframe - activeLine.cframe.Position)
    activeLine.part.CFrame = cf
    activeLine.cframe = cf
end)

local function spawnHologramLine(text, sideIsLeft)
    local spawnCF = getSpawnCFrame(sideIsLeft)

    local part = Instance.new("Part")
    part.Name = "HoloLine3D"
    part.Size = Vector3.new(10.0, 2.0, 0.1)
    part.CFrame = spawnCF
    part.Transparency = 1
    part.Anchored = true
    part.CanCollide = false
    part.Massless = true
    part.Parent = container

    local sGui = Instance.new("SurfaceGui")
    sGui.Name = "HoloSurface"
    sGui.Adornee = part
    sGui.Face = Enum.NormalId.Front
    sGui.AlwaysOnTop = true
    sGui.LightInfluence = 0
    sGui.CanvasSize = Vector2.new(1200, 240)
    sGui.Parent = part

    local label = Instance.new("TextLabel")
    label.Size = UDim2.new(1, 0, 1, 0)
    label.BackgroundTransparency = 1
    label.Font = Enum.Font.BuilderSansBold
    label.TextScaled = true
    label.TextColor3 = CONFIG.LyricsColor
    label.Text = text
    label.TextTransparency = 1
    label.Parent = sGui

    local stroke = Instance.new("UIStroke")
    stroke.Thickness = 3.8
    stroke.Color = CONFIG.LyricsAccentColor
    stroke.Transparency = 1
    stroke.Parent = label

    local grad = Instance.new("UIGradient")
    grad.Color = ColorSequence.new({
        ColorSequenceKeypoint.new(0.0, Color3.new(1, 1, 1)),
        ColorSequenceKeypoint.new(0.35, Color3.new(1, 1, 1)),
        ColorSequenceKeypoint.new(0.5, Color3.new(0.75, 0.75, 0.75)),
        ColorSequenceKeypoint.new(0.65, Color3.new(1, 1, 1)),
        ColorSequenceKeypoint.new(1.0, Color3.new(1, 1, 1)),
    })
    grad.Rotation = 12
    grad.Parent = label

    TweenService:Create(label, TweenInfo.new(0.25, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
        TextTransparency = 0
    }):Play()
    TweenService:Create(stroke, TweenInfo.new(0.25, Enum.EasingStyle.Quart, Enum.EasingDirection.Out), {
        Transparency = 0
    }):Play()

    return { part = part, cframe = spawnCF, gradient = grad, text = text, sideIsLeft = sideIsLeft }
end

local function dropLettersWithPhysics(lineData)
    if not lineData or not lineData.part then return end

    local fullText = lineData.text
    local baseCF   = lineData.cframe
    local length   = #fullText
    lineData.part:Destroy()

    local letterWidthStuds = 10.0 / math.max(length, 1)
    local spacing = math.clamp(letterWidthStuds, 0.4, 0.85)

    for i = 1, length do
        local char = fullText:sub(i, i)
        if char:match("%S") then
            local offsetFactor = (i - (length / 2)) * spacing
            local letterCF = baseCF * CFrame.new(offsetFactor, 0, 0)

            local pPart = Instance.new("Part")
            pPart.Name = "LetterPart"
            pPart.Size = Vector3.new(0.7, 1.1, 0.1)
            pPart.CFrame = letterCF
            pPart.Transparency = 1
            pPart.Anchored = false
            pPart.CanCollide = true
            pPart.Massless = true
            pPart.CustomPhysicalProperties = PhysicalProperties.new(0.8, 0.3, CONFIG.LetterBounce, 1, 1)
            pPart.Parent = container

            local charGui = Instance.new("SurfaceGui")
            charGui.Adornee = pPart
            charGui.Face = Enum.NormalId.Front
            charGui.AlwaysOnTop = true
            charGui.LightInfluence = 0
            charGui.CanvasSize = Vector2.new(120, 180)
            charGui.Parent = pPart

            local charLabel = Instance.new("TextLabel")
            charLabel.Size = UDim2.new(1, 0, 1, 0)
            charLabel.BackgroundTransparency = 1
            charLabel.Font = Enum.Font.BuilderSansBold
            charLabel.TextScaled = true
            charLabel.TextColor3 = CONFIG.LyricsColor
            charLabel.Text = char
            charLabel.Parent = charGui

            local charStroke = Instance.new("UIStroke")
            charStroke.Thickness = 2.8
            charStroke.Color = CONFIG.LyricsAccentColor
            charStroke.Parent = charLabel

            local spread = (offsetFactor / 10.0) * 5.0
            pPart.AssemblyLinearVelocity = (baseCF.RightVector * spread)
                + (baseCF.LookVector * math.random(1, 3))
                + Vector3.new(math.random(-2, 2), (math.random(40, 65) / 10), math.random(-2, 2))
            pPart.AssemblyAngularVelocity = Vector3.new(math.random(-9, 9), math.random(-9, 9), math.random(-9, 9))

            local fadeInfo = TweenInfo.new(CONFIG.LetterFadeTime, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
            TweenService:Create(charGui, fadeInfo, { CanvasSize = Vector2.new(15, 25) }):Play()
            TweenService:Create(charLabel, fadeInfo, { TextTransparency = 1 }):Play()
            TweenService:Create(charStroke, fadeInfo, { Transparency = 1 }):Play()

            Debris:AddItem(pPart, CONFIG.LetterFadeTime + 0.3)
        end
    end
end

local function nextLyric(text)
    if activeLine then
        dropLettersWithPhysics(activeLine)
        activeLine = nil
    end

    if text and text ~= "" then
        activeLine = spawnHologramLine(text, isLeft)
        isLeft = not isLeft
    end
end

-- Appearance arrives with /api/current; missing settings keep local defaults.
local remoteValues = {}
local colorSettings = {
    backgroundColor = "AmoledBlack", glassBorderColor = "GlassBorderColor",
    textColor = "TextColor", subtextColor = "SubtextColor", accentColor = "AccentColor",
    lyricsColor = "LyricsColor", lyricsAccentColor = "LyricsAccentColor",
}
local numberSettings = {
    backgroundTransparency = { "BackgroundTransparency", 0, 0.9 },
    glassBorderTransparency = { "GlassBorderTransp", 0, 1 },
    pillWidth = { "PillWidth", 180, 500 }, pillHeight = { "PillHeight", 32, 64 },
    expandedWidth = { "ExpandedWidth", 320, 600 }, expandedHeight = { "ExpandedHeight", 180, 300 },
    vinylSpinSpeed = { "VinylSpinSpeed", 0, 180 },
    lyricsDistance = { "LyricsDistance", 2, 30 }, sideOffset = { "SideOffset", 0, 12 },
    heightOffset = { "HeightOffset", -5, 5 }, letterFadeTime = { "LetterFadeTime", 0.2, 4 },
    letterBounce = { "LetterBounce", 0, 1 },
    islandX = { "IslandX", 0, 1 }, islandY = { "IslandY", 0, 1 },
}

local function applyRemoteConfig(settings)
    if type(settings) ~= "table" then return end
    local oldPillWidth, oldPillHeight = CONFIG.PillWidth, CONFIG.PillHeight
    local oldExpandedWidth, oldExpandedHeight = CONFIG.ExpandedWidth, CONFIG.ExpandedHeight
    local oldPosition, oldX, oldY = CONFIG.IslandPosition, CONFIG.IslandX, CONFIG.IslandY
    local changed = false
    for key, target in pairs(colorSettings) do
        local value = settings[key]
        if type(value) == "string" and value:match("^#%x%x%x%x%x%x$") and remoteValues[key] ~= value then
            CONFIG[target] = Color3.fromRGB(tonumber(value:sub(2, 3), 16), tonumber(value:sub(4, 5), 16), tonumber(value:sub(6, 7), 16))
            remoteValues[key] = value
            changed = true
        end
    end
    for key, limits in pairs(numberSettings) do
        local value = settings[key]
        if (dragging or os.clock() < positionPendingUntil) and (key == "islandX" or key == "islandY") then value = nil end
        if type(value) == "number" and value == value and value ~= math.huge and value ~= -math.huge then
            value = math.clamp(value, limits[2], limits[3])
            if remoteValues[key] ~= value then
                CONFIG[limits[1]] = value
                remoteValues[key] = value
                changed = true
            end
        end
    end
    if type(settings.lyricsEnabled) == "boolean" and settings.lyricsEnabled ~= CONFIG.LyricsEnabled then
        CONFIG.LyricsEnabled = settings.lyricsEnabled
        changed = true
        if not CONFIG.LyricsEnabled then
            container:ClearAllChildren()
            activeLine = nil
            lastLineText = ""
        end
    end
    local strings = { islandPosition = "IslandPosition", lyricsMode = "LyricsMode", visibilityKey = "VisibilityKey", previousKey = "PreviousKey", toggleKey = "ToggleKey", nextKey = "NextKey" }
    for key, target in pairs(strings) do
        local value = settings[key]
        local valid = (key == "islandPosition" and (value == "top" or value == "bottom" or value == "custom"))
            or (key == "lyricsMode" and (value == "world" or value == "island"))
            or (type(value) == "string" and target:match("Key$") and (value:match("^F%d%d?$") or value:match("^[A-Z]$")))
        if valid and not ((dragging or os.clock() < positionPendingUntil) and key == "islandPosition") and value ~= CONFIG[target] then CONFIG[target] = value; changed = true end
    end
    if type(settings.hotkeysEnabled) == "boolean" then CONFIG.HotkeysEnabled = settings.hotkeysEnabled end
    for key, target in pairs({ lyricsFollowPlayer = "LyricsFollowPlayer", lyricsFaceCamera = "LyricsFaceCamera" }) do
        local value = settings[key]
        if type(value) == "boolean" and value ~= CONFIG[target] then CONFIG[target] = value; changed = true end
    end
    if CONFIG.LyricsMode ~= "world" and activeLine then
        container:ClearAllChildren(); activeLine = nil; lastLineText = ""
    end
    if not changed then return end

    islandLyric.TextColor3 = CONFIG.LyricsColor
    islandLyric.Visible = CONFIG.LyricsEnabled and CONFIG.LyricsMode == "island"
    applyAppearance()
    updateLikeButton()
    pillWave.TextColor3, cardWave.TextColor3 = CONFIG.AccentColor, CONFIG.AccentColor
    islandStroke.Color = CONFIG.GlassBorderColor
    islandStroke.Transparency = CONFIG.GlassBorderTransp
    cardVinylStroke.Color = CONFIG.GlassBorderColor
    cardVinylStroke.Transparency = CONFIG.GlassBorderTransp
    for _, label in ipairs({ pillTitle, cardTitle }) do label.TextColor3 = CONFIG.TextColor end
    for _, label in ipairs({ cardArtist, timeElapsed, timeRemaining }) do label.TextColor3 = CONFIG.SubtextColor end
    for _, button in ipairs({ prevBtn, toggleBtn, nextBtn }) do button.ImageColor3 = CONFIG.TextColor end
    progressFill.BackgroundColor3 = CONFIG.TextColor
    for _, bar in ipairs(vizBars) do bar.BackgroundColor3 = CONFIG.AccentColor end
    for _, vinyl in ipairs({ pillVinyl, cardVinyl }) do
        if vinyl.Image == LUCIDE_ICONS.Disc then vinyl.ImageColor3 = CONFIG.SubtextColor end
    end

    local sizeChanged = oldPillWidth ~= CONFIG.PillWidth or oldPillHeight ~= CONFIG.PillHeight
        or oldExpandedWidth ~= CONFIG.ExpandedWidth or oldExpandedHeight ~= CONFIG.ExpandedHeight
    if sizeChanged then
        local width = isExpanded and CONFIG.ExpandedWidth or CONFIG.PillWidth
        local height = isExpanded and CONFIG.ExpandedHeight or CONFIG.PillHeight
        island.Size = UDim2.new(0, width, 0, height)
        islandCorner.CornerRadius = UDim.new(0, isExpanded and 28 or CONFIG.PillHeight / 2)
    end
    if sizeChanged or oldPosition ~= CONFIG.IslandPosition or oldX ~= CONFIG.IslandX or oldY ~= CONFIG.IslandY then applyIslandPosition() end
    if activeLine and activeLine.part then
        activeLine.cframe = getSpawnCFrame(activeLine.sideIsLeft)
        activeLine.part.CFrame = activeLine.cframe
    end
    -- Recolor the active line and letters already falling in the world.
    for _, item in ipairs(container:GetDescendants()) do
        if item:IsA("TextLabel") then item.TextColor3 = CONFIG.LyricsColor end
        if item:IsA("UIStroke") then item.Color = CONFIG.LyricsAccentColor end
    end
end

-- =========================================================================
-- АНИМАЦИИ КАДРА (ВИНИЛ, ЭКВАЛАЙЗЕР, ГРАДИЕНТ)
-- =========================================================================
local vinylRotation = 0
local vizTick = 0
local isCurrentlyPlaying = false

connect(RunService.RenderStepped, function(dt)
    if isCurrentlyPlaying then
        -- Вращение винила
        vinylRotation = (vinylRotation + (dt * CONFIG.VinylSpinSpeed)) % 360
        pillVinyl.Rotation = vinylRotation
        cardVinyl.Rotation = vinylRotation

        -- Анимация столбиков звуковой волны
        vizTick = vizTick + (dt * 12)
        for i = 1, 3 do
            local h = 4 + math.abs(math.sin(vizTick + (i * 1.5))) * 10
            vizBars[i].Size = UDim2.new(0, 3, 0, h)
        end
    else
        for i = 1, 3 do
            vizBars[i].Size = UDim2.new(0, 3, 0, 3)
        end
    end

    -- Перелив градиента строки
    if activeLine and activeLine.gradient then
        local wave = ((vizTick * 0.1) % 2.6) - 1.3
        activeLine.gradient.Offset = Vector2.new(wave, 0)
    end
end)

-- =========================================================================
-- СИНХРОНИЗАЦИОННЫЙ ЦИКЛ HEARTBEAT (КАЖДЫЕ 0.1 СЕК)
-- =========================================================================
local serverSession = nil
local serverTrack = nil
local coverLoading = false
local coverGeneration = 0
task.spawn(function()
    while islandGui.Parent do
        local rawJson = sendGet(API_BASE .. "/api/current?client=roblox&nonce=" .. tostring(os.clock()))
        if not islandGui.Parent then break end
        if rawJson then
            local ok, data = pcall(function()
                return HttpService:JSONDecode(rawJson)
            end)

            if ok and type(data) == "table" then
                if (data.sessionId and data.sessionId ~= serverSession) or data.trackId ~= serverTrack then
                    serverSession = data.sessionId
                    serverTrack = data.trackId
                    likePending = false
                    artwork.Image = ""
                    pillVinyl.Image, cardVinyl.Image = LUCIDE_ICONS.Disc, LUCIDE_ICONS.Disc
                    applyAppearance()
                    cachedCoverUrl, cachedAssetId = "", nil
                    coverGeneration = coverGeneration + 1
                    lastLineText = ""
                    container:ClearAllChildren()
                    activeLine = nil
                end
                islandLyric.Text = data.playing and (data.currentLine or "") or ""
                applyRemoteConfig(data.roblox)
                applyRemoteAppearance(data.appearance)
                clientTrackId = data.trackId or ""
                clientLiked = data.liked == true
                clientCanLike = data.canLike == true and clientTrackId ~= ""
                if likePending and (clientLiked == likeTarget or os.clock() >= likeDeadline) then likePending = false end
                updateLikeButton()
                local wave = data.isWave == true and clientTrackId ~= ""
                clientCanDislike = wave
                dislikeBtn.Visible = wave
                dislikeBtn.ImageColor3 = CONFIG.SubtextColor
                dislikeBtn.ImageTransparency = dislikePendingTrack == clientTrackId and os.clock() < dislikeDeadline and 0.45 or 0
                dislikeBtn.Active = wave and not (dislikePendingTrack == clientTrackId and os.clock() < dislikeDeadline)
                local waveText = type(data.waveLabel) == "string" and data.waveLabel ~= "" and data.waveLabel or "My Wave"
                if pillWave.Text ~= waveText then pillWave.Text, cardWave.Text = waveText, waveText end
                if pillWave.Visible ~= wave then
                    pillWave.Visible, cardWave.Visible = wave, wave
                    pillTitle.Position = wave and UDim2.new(0, 36, 0.35, 0) or UDim2.new(0, 36, 0, 0)
                    pillTitle.Size = wave and UDim2.new(1, -72, 0.6, 0) or UDim2.new(1, -72, 1, 0)
                end
                isCurrentlyPlaying = data.playing or false

                local title = (data.title and data.title ~= "") and data.title or "Unknown"
                local artist = (data.artist and data.artist ~= "") and data.artist or "Unknown Artist"

                if pillTitle.Text ~= title then pillTitle.Text, cardTitle.Text = title, title end
                if cardArtist.Text ~= artist then cardArtist.Text = artist end
                local playbackIcon = isCurrentlyPlaying and LUCIDE_ICONS.Pause or LUCIDE_ICONS.Play
                if toggleBtn.Image ~= playbackIcon then toggleBtn.Image = playbackIcon end

                -- Обновление обложки (getcustomasset)
                if data.cover and data.cover ~= "" and data.cover ~= cachedCoverUrl and not coverLoading then
                    coverLoading = true
                    local generation = coverGeneration
                    task.spawn(function()
                        local asset = loadCoverAsset(data.cover)
                        coverLoading = false
                        if not islandGui.Parent then return end
                        if generation ~= coverGeneration then cachedCoverUrl, cachedAssetId = "", nil; return end
                        if asset then
                            pillVinyl.Image = asset
                            pillVinyl.ImageColor3 = Color3.new(1, 1, 1)
                            cardVinyl.Image = asset
                            cardVinyl.ImageColor3 = Color3.new(1, 1, 1)
                            artwork.Image = asset
                            applyAppearance()
                        end
                    end)
                elseif not data.cover or data.cover == "" then
                    artwork.Image = ""
                    applyAppearance()
                    pillVinyl.Image = LUCIDE_ICONS.Disc
                    pillVinyl.ImageColor3 = CONFIG.SubtextColor
                    cardVinyl.Image = LUCIDE_ICONS.Disc
                    cardVinyl.ImageColor3 = CONFIG.SubtextColor
                end

                -- Тайминг и прогресс
                local pos = data.position or 0
                local dur = data.duration or 0
                local rem = math.max(0, dur - pos)

                timeElapsed.Text = formatTime(pos)
                timeRemaining.Text = "-" .. formatTime(rem)

                if dur > 0 then
                    progressFill.Size = UDim2.new(math.clamp(pos / dur, 0, 1), 0, 1, 0)
                else
                    progressFill.Size = UDim2.new(0, 0, 1, 0)
                end

                -- 3D Лирика
                if CONFIG.LyricsEnabled and CONFIG.LyricsMode == "world" and isCurrentlyPlaying and data.currentLine and data.currentLine ~= "" then
                    if data.currentLine ~= lastLineText then
                        lastLineText = data.currentLine
                        nextLyric(data.currentLine)
                    end
                else
                    if lastLineText ~= "" then
                        lastLineText = ""
                        nextLyric("")
                    end
                end
            end
        else
            -- Плеер оффлайн (offline rn)
            isCurrentlyPlaying = false
            islandLyric.Text = ""
            if cachedCoverUrl ~= "" then cachedCoverUrl, cachedAssetId = "", nil; coverGeneration = coverGeneration + 1 end
            pillTitle.Text = "offline rn"
            cardTitle.Text = "offline rn"
            cardArtist.Text = "waiting for yoxium..."
            toggleBtn.Image = LUCIDE_ICONS.Play
            pillVinyl.Image = LUCIDE_ICONS.Disc
            pillVinyl.ImageColor3 = CONFIG.SubtextColor
            cardVinyl.Image = LUCIDE_ICONS.Disc
            cardVinyl.ImageColor3 = CONFIG.SubtextColor
            artwork.Image = ""
            applyAppearance()
            clientTrackId, clientLiked, clientCanLike, likePending = "", false, false, false
            clientCanDislike = false
            dislikeBtn.Visible = false
            updateLikeButton()
            pillWave.Visible, cardWave.Visible = false, false
            pillTitle.Position, pillTitle.Size = UDim2.new(0, 36, 0, 0), UDim2.new(1, -72, 1, 0)
            timeElapsed.Text = "0:00"
            timeRemaining.Text = "-0:00"
            progressFill.Size = UDim2.new(0, 0, 1, 0)

            if lastLineText ~= "" then
                lastLineText = ""
                nextLyric("")
            end
        end

        task.wait(0.1) -- Heartbeat 0.1s
    end
end)

print("[YOXIUM] Apple Dynamic Island (AMOLED & Lucide) Loaded!")
