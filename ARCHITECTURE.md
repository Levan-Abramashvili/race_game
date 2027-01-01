# Архитектура игры «Гонщик» (как есть)

Схема отражает текущую структуру проекта: что за что отвечает и кто кого вызывает.

```mermaid
flowchart TD
    HTML["index.html<br/>canvas #game"] --> MAIN["main.ts<br/>находит canvas, создаёт игру"]
    MAIN --> GAME["RacerGame<br/>(src/game/RacerGame.ts)"]

    subgraph INPUT["Ввод"]
        KEYS["onKeyDown / onKeyUp<br/>← → A D, Esc, Enter, M"]
        MOUSE["onMouseDown / onTouch*<br/>клик, тап, свайп → handleTap()"]
    end

    subgraph STATE["Состояние игры"]
        ST["score, speed, phase 1–3, mode (levels/endless),<br/>levelIndex, locationIndex, lives,<br/>coins, totalCoins, paused, gameOver,<br/>started, levelComplete, ramFrames,<br/>enemies, bonuses, trees, difficulty,<br/>playerVx/playerTilt, banner*"]
    end

    subgraph LOOP["Игровой цикл"]
        UPDATE["update()"]
        DRAW["draw()"]
        LOOPF["loop() → requestAnimationFrame"]
    end

    subgraph LOGIC["Правила (внутри update)"]
        MOVE["Движение игрока (инерция),<br/>дороги, декора, бонусов"]
        SPAWN["spawnEnemy() / pickEnemyKind() /<br/>spawnBonus() / spawnCoinLine()<br/>волны плотности, пары в фазе 3"]
        COLLIDE["collide()<br/>столкновения, таран, жизни, монеты"]
        SCORE["Очки и ускорение"]
        PHASE["enterPhase(2|3) / enterLocation() /<br/>completeLevel() — по score и режиму"]
    end

    subgraph RENDER["Отрисовка (внутри draw)"]
        ROAD["drawRoad / drawDecor (локации)"]
        CARS["drawCar → drawBike / drawTruck / drawVan /<br/>drawBus / drawSport / drawPickup<br/>drawBonus / drawPoliceLights"]
        HUD["drawHUD<br/>очки, рекорд, монеты, скорость,<br/>фаза, уровень/локация, сердца, таран"]
        MENU["drawMenu<br/>режим, сложность, СТАРТ"]
        OVER["drawOverlay / drawGameOverOverlay /<br/>drawLevelCompleteOverlay"]
        BANNER["drawPhaseBanner<br/>«ФАЗА N» / «ЛОКАЦИЯ» из banner*"]
        PAUSEBTN["drawPauseButton ⏸"]
    end

    CFG["constants.ts<br/>все настройки"]
    TYPES["types.ts<br/>типы объектов"]
    STORAGE["localStorage<br/>рекорд (BEST_KEY), банк монет (COINS_KEY),<br/>прогресс уровней (LEVEL_KEY)"]

    HTML --> MAIN
    KEYS --> ST
    MOUSE --> ST
    KEYS -->|"Enter → startGame()"| RESTART["startGame() / returnToMenu()"]
    MOUSE --> RESTART
    RESTART --> ST

    LOOPF --> UPDATE
    LOOPF --> DRAW

    UPDATE --> STATE
    UPDATE --> LOGIC
    LOGIC --> ST

    DRAW --> RENDER
    RENDER --> ST

    CFG -.->|"читают параметры"| UPDATE
    CFG -.-> DRAW
    TYPES -.->|"типы"| GAME
    UPDATE -->|"рекорд, монеты, уровень"| STORAGE
    STORAGE -->|"лучший счёт, монеты, уровень"| ST

    PHASE -->|"phase = 2|3, локация, levelComplete, баннер"| ST
    ST -->|"phase: скорость ×1.1 / ×1.25,<br/>спавн ×0.95 / ×0.9, пары в фазе 3;<br/>уровень: своя цель, фазы и скорость"| UPDATE
```

## Кто что меняет

| Часть | Где | Кто вызывает / кто меняет |
|---|---|---|
| Ввод | `onKeyDown`, `onKeyUp`, `onMouseDown`, `onTouch*` | DOM-события → `keys`, `paused`, `started`, `mode`, `handleTap()`, `startGame()` |
| Меню и кнопки | `handleTap()`, `getMenuLayout()`, `getOverLayout()`, `getPauseButton()` | клик/тап → выбор режима и сложности, старт, рестарт, пауза, меню |
| Состояние | поля `RacerGame` | меняются только в `update()`, `startGame()`, `returnToMenu()`, обработчиках ввода |
| Правила | `update()` | вызывает `spawnEnemy`, `pickEnemyKind`, `spawnBonus`, `spawnCoinLine`, `collide`, `enterPhase`, `enterLocation`, `completeLevel` |
| Фазы и режимы | `enterPhase(2|3)`, `enterLocation()`, `completeLevel()` | вызываются из `update()` по `score`, `mode` и порогам уровня; читаются в `roadSpeed`, `spawnMult`, `maxSpeed`, HUD |
| Настройки | `constants.ts` | только читаются; ничего не меняют |
| Отрисовка | `draw()` и `draw*` | читает состояние, само состояние не меняет |
| Цикл | `loop()` | `update()` → `updateEffects()` → `draw()` → `requestAnimationFrame` |

## Хрупкое место

`update()` — один большой метод, который делает сразу всё: движение, спавн, коллизии,
очки, фазы, режимы. Новое правило легко ломает соседнее (например, фазы и локации трогают
скорость, спавн, врагов, бонусы, HUD и экраны).
