-- O ícone da categoria passa a vir do banco. Preenche as categorias que ainda
-- não têm um ícone conhecido, usando a mesma regra por nome que o front aplicava.
WITH normalizada AS (
  SELECT id,
    lower(translate(nome,
      'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
      'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')) AS nome
  FROM "Categoria"
  WHERE icone IS NULL OR icone NOT IN (
    'apple', 'shirt', 'armchair', 'refrigerator', 'book-open', 'toy-brick', 'sparkles',
    'cooking-pot', 'footprints', 'monitor', 'package', 'baby', 'bike', 'dog', 'gamepad-2',
    'heart-pulse', 'home', 'lamp', 'laptop', 'music', 'palette', 'pill', 'smartphone',
    'tent', 'trophy', 'wrench', 'car', 'flower-2', 'gift', 'graduation-cap', 'hammer',
    'shopping-bag', 'utensils', 'watch', 'backpack', 'bed', 'blocks', 'brush', 'camera',
    'leaf'
  )
)
UPDATE "Categoria" c
SET icone = CASE
  WHEN n.nome LIKE '%alimento%' THEN 'apple'
  WHEN n.nome LIKE '%roup%' THEN 'shirt'
  WHEN n.nome LIKE '%move%' THEN 'armchair'
  WHEN n.nome LIKE '%eletrodom%' THEN 'refrigerator'
  WHEN n.nome LIKE '%livr%' OR n.nome LIKE '%estud%' OR n.nome LIKE '%educa%' THEN 'book-open'
  WHEN n.nome LIKE '%brinqued%' THEN 'toy-brick'
  WHEN n.nome LIKE '%higiene%' OR n.nome LIKE '%beleza%' THEN 'sparkles'
  WHEN n.nome LIKE '%utensil%' THEN 'cooking-pot'
  WHEN n.nome LIKE '%calcad%' THEN 'footprints'
  WHEN n.nome LIKE '%eletron%' THEN 'monitor'
  ELSE 'package'
END
FROM normalizada n
WHERE c.id = n.id;
