# Архитектура игры «Гонщик» (как есть)

Схема отражает текущую структуру проекта: что за что отвечает и кто кого вызывает.

```mermaid
flowchart TD
    HTML["index.html<br/>canvas #game"] --> MAIN["main.ts<br/>находит canvas, создаёт игру"]
    MAIN --> GAME["RacerGame<br/>(src/game/RacerGame.ts)"]

    subgraph INPUT["Ввод"]
        KEYS["onKeyDown / onKeyUp<br/>← → A D, Esc, Enter"]
        TOUCH["onTouchStart / Move / End<br/>свайпы"]
    end

    subgraph STATE["Состояние игры"]
        ST["score, speed, phase, paused,<br/>gameOver, started, ramFrames,<br/>bonus, enemies, trees"]
    end

    subgraph LOOP["Игровой цикл"]
        UPDATE["update()"]
        DRAW["draw()"]
        LOOPF["loop() → requestAnimationFrame"]
    end

    subgraph LOGIC["Правила (внутри update)"]
        MOVE["Движение игрока,<br/>дороги, деревьев, бонуса"]
        SPAWN["spawnEnemy() / spawnBonus()<br/>волны плотности"]
        COLLIDE["collide()<br/>столкновения и таран"]
        SCORE["Очки и ускорение"]
        PHASE["enterPhase2()<br/>переход по score ≥ PHASE2_SCORE"]
    end

    subgraph RENDER["Отрисовка (внутри draw)"]
        ROAD["drawRoad / drawTrees"]
        CARS["drawCar / drawPolice / drawBonus"]
        HUD["drawHUD<br/>очки, рекорд, скорость, ФАЗА 2"]
        OVER["drawOverlay<br/>старт / пауза / авария"]
        BANNER["drawPhaseBanner<br/>«ФАЗА 2»"]
    end

    CFG["constants.ts<br/>все настройки"]
    TYPES["types.ts<br/>типы объектов"]
    STORAGE["localStorage<br/>рекорд (BEST_KEY)"]

    HTML --> MAIN
    KEYS --> ST
    TOUCH --> ST
    KEYS -->|"Enter → restart()"| RESTART["restart()"]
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
    UPDATE -->|"рекорд"| STORAGE
    STORAGE -->|"лучший счёт"| ST

    PHASE -->|"phase = 2, баннер"| ST
    ST -->|"phase === 2:<br/>скорость ×1.25,<br/>спавн ×0.7"| UPDATE
```

## Кто что меняет

| Часть | Где | Кто вызывает / кто меняет |
|---|---|---|
| Ввод | `onKeyDown`, `onKeyUp`, `onTouch*` | DOM-события → `keys`, `paused`, `started`, `restart()` |
| Состояние | поля `RacerGame` | меняются только в `update()`, `restart()`, обработчиках ввода |
| Правила | `update()` | вызывает `spawnEnemy`, `spawnBonus`, `collide`, `enterPhase2` |
| Фаза 2 | `enterPhase2()` | вызывается из `update()` при `score >= PHASE2_SCORE`; читается в `roadSpeed` и спавне |
| Настройки | `constants.ts` | только читаются; ничего не меняют |
| Отрисовка | `draw()` и `draw*` | читает состояние, само состояние не меняет |
| Цикл | `loop()` | `update()` → `draw()` → `requestAnimationFrame` |

## Хрупкое место

`update()` — один большой метод, который делает сразу всё: движение, спавн, коллизии,
очки, фазу. Новое правило легко ломает соседнее (например, фаза 2 трогает сразу скорость,
спавн, врагов, бонус и HUD).
