import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import MenuTreeNode from "./MenuTreeNode";
import { Plus, X, Edit, Trash2, Menu, ChevronRight } from 'lucide-react';
import axios from 'axios';
import { jwtDecode } from 'jwt-decode';

const isRootCategory = (cat, root) => {
  if (!cat || !root) return false;

  return (
    String(cat.id).toLowerCase() === String(root).toLowerCase() ||
    String(cat.name).toLowerCase() === String(root).toLowerCase()
  );
};

const MenuCategoryTree = ({
  categories = [],
  selectedCategoryId,
  onSelectCategory,
  clientId,
  token,
  onCategoriesUpdate,
  menuConfig
}) => {
  // const [expandedCategories, setExpandedCategories] = useState(['All Categories']);
  const [expandedCategories, setExpandedCategories] = useState([]);

  // Drag & Drop states
  const [draggedItem, setDraggedItem] = useState(null);
  const [dragOverItem, setDragOverItem] = useState(null);
  const [dragOverPosition, setDragOverPosition] = useState(null);

  // Modal states
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  // Form states
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDescription, setNewCategoryDescription] = useState("");
  const [editingCategory, setEditingCategory] = useState(null);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editNewSubcategoryName, setEditNewSubcategoryName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const getDisplayCategories = () => {
    if (!categories?.length) return [];

    // 🔥 No filtering, return full tree
    return categories;
  };
  // const getDisplayCategories = () => {
  //   if (!categories?.length || !menuConfig) return [];

  //   const { root } = menuConfig;

  //   // find actual configured root node
  //   const findRoot = (nodes) => {
  //     for (const node of nodes) {
  //       if (
  //         String(node.id).toLowerCase() === String(root).toLowerCase() ||
  //         String(node.name).toLowerCase() === String(root).toLowerCase()
  //       ) {
  //         return node;
  //       }
  //       if (node.children?.length) {
  //         const found = findRoot(node.children);
  //         if (found) return found;
  //       }
  //     }
  //     return null;
  //   };

  //   const rootNode = findRoot(categories);
  //   if (!rootNode) return categories;

  //   const visibleChildren = [];

  //   for (const level1 of rootNode.children || []) {
  //     for (const level2 of level1.children || []) {
  //       visibleChildren.push(level2); // keep SAME object reference
  //     }
  //   }

  //   return [
  //     {
  //       id: "__virtual_root__",
  //       name: "All Categories",
  //       isVirtualRoot: true,
  //       children: visibleChildren
  //     }
  //   ];
  // };

  const displayCategories = useMemo(() => getDisplayCategories(), [categories, menuConfig]);

const normalizeIdPart = (value) => {
  return value
    ?.toLowerCase()
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
};

const generateCategoryId = (name, parentName, existingCategories = [], parentId = null) => {
  const parentNorm = normalizeIdPart(parentName);

  // If parent is root → prefix is "menu"
  // If parent is anything else → prefix is parent's normalized name
  const isDirectUnderRoot = parentId
    ? String(parentId).toLowerCase() === String(menuConfig?.root).toLowerCase()
    : false;

  const prefix = isDirectUnderRoot ? "menu" : parentNorm;

  const existingNumbers = existingCategories
    .map(c => c.id)
    .filter(id => new RegExp(`^${prefix}_\\d+$`, 'i').test(id))
    .map(id => {
      const match = id.match(/(\d+)$/);
      return match ? Number(match[1]) : 0;
    });

  const nextNumber = (Math.max(0, ...existingNumbers) + 1)
    .toString()
    .padStart(2, "0");

  return `${prefix}_${nextNumber}`;
};

  const getCategoriesAtLevel = (nodes, targetLevel, level = 1) => {
    let result = [];

    for (const node of nodes) {
      if (level === targetLevel) {
        result.push(node);
      }
      if (node.children?.length) {
        result = result.concat(
          getCategoriesAtLevel(node.children, targetLevel, level + 1)
        );
      }
    }

    return result;
  };

  const findPathById = (nodes, targetId, path = []) => {
    const quickMenuCategories = getCategoriesAtLevel(
      categories,
      MENU_HIERARCHY_LEVEL
    );

    for (const node of nodes) {
      const newPath = [...path, node.id];
      if (node.id === targetId) return newPath;
      if (node.children?.length) {
        const found = findPathById(node.children, targetId, newPath);
        if (found) return found;
      }
    }
    return null;
  };
  const hasInitializedExpanded = useRef(false)

  useEffect(() => {
    if (!displayCategories.length) return;
    
    const topLevelIds = displayCategories.map(cat => cat.id);
    
    if (!hasInitializedExpanded.current) {
      // First load — set top-level only
      setExpandedCategories(topLevelIds);
      hasInitializedExpanded.current = true;
    } else {
      // Zone changed — preserve existing expanded state,
      // just ensure top-level ids are still in the list
      setExpandedCategories(prev => {
        const merged = new Set([...prev, ...topLevelIds]);
        return Array.from(merged);
      });
    }
  }, [displayCategories]);
  // useEffect(() => {
  //   if (!displayCategories.length) return;

  //   const expandAll = (nodes) => {
  //     let ids = [];

  //     nodes.forEach(node => {
  //       ids.push(node.id);

  //       if (node.children?.length) {
  //         ids = ids.concat(expandAll(node.children));
  //       }
  //     });

  //     return ids;
  //   };

  //   setExpandedCategories(expandAll(displayCategories));

  // }, [displayCategories]);
  // useEffect(() => {
  //   if (!selectedCategoryId || !displayCategories.length) return;

  //   const expandParents = (nodes, targetId, parents = []) => {
  //     for (const node of nodes) {
  //       if (node.id === targetId) return parents;

  //       if (node.children?.length) {
  //         const found = expandParents(node.children, targetId, [...parents, node.id]);
  //         if (found) return found;
  //       }
  //     }
  //     return null;
  //   };

  //   const parents = expandParents(displayCategories, selectedCategoryId);

  //   setExpandedCategories(prev => {
  //     const same =
  //       prev.length === (parents?.length || 0) &&
  //       prev.every((v, i) => v === parents[i]);

  //     return same ? prev : parents || [];
  //   });

  // }, [selectedCategoryId, displayCategories]);



  const buildLocalParentMap = (cats) => {
    const map = {};
    const traverse = (nodes, parentId = null) => {
      nodes.forEach(n => {
        if (parentId && n.id !== "all") {
          map[n.id] = parentId;
        }
        if (n.children?.length) {
          traverse(n.children, n.id);
        }
      });
    };
    traverse(cats);
    return map;
  };

  // Drag & Drop Handlers
  const handleDragStart = (e, category) => {
    e.stopPropagation();
    setDraggedItem(category);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, category) => {
    e.preventDefault();
    e.stopPropagation();

    if (!draggedItem || draggedItem.id === category.id) return;

    // Prevent dropping parent into its own child
    if (isDescendant(category, draggedItem)) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const mouseY = e.clientY - rect.top;
    const height = rect.height;

    // Determine drop position
    if (mouseY < height * 0.25) {
      setDragOverPosition('above');
    } else if (mouseY > height * 0.75) {
      setDragOverPosition('below');
    } else {
      // Only allow "inside" if category can have children
      setDragOverPosition(category.id !== 'all' ? 'inside' : 'below');
    }

    setDragOverItem(category);
  };

  const handleDrop = async (e, targetCategory) => {
    e.preventDefault();
    e.stopPropagation();

    if (!draggedItem || draggedItem.id === targetCategory.id) {
      resetDragState();
      return;
    }

    // Prevent dropping parent into child
    if (isDescendant(targetCategory, draggedItem)) {
      alert("Cannot move a parent category into its own child");
      resetDragState();
      return;
    }

    try {
      await handleCategoryReorder(draggedItem, targetCategory, dragOverPosition);
      resetDragState();
    } catch (error) {
      console.error("Drop failed:", error);
      resetDragState();
    }
  };

  const handleDragEnd = () => {
    resetDragState();
  };

  const resetDragState = () => {
    setDraggedItem(null);
    setDragOverItem(null);
    setDragOverPosition(null);
  };

  // Check if targetCat is a descendant of sourceCat
  const isDescendant = (targetCat, sourceCat) => {
    const checkChildren = (cat) => {
      if (cat.id === sourceCat.id) return true;
      if (cat.children) {
        return cat.children.some(child => checkChildren(child));
      }
      return false;
    };
    return checkChildren(targetCat);
  };

  const fetchCategoryById = async (categoryId) => {
    const response = await axios.get(
      `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/read_category?category_id=${categoryId}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const category = response?.data?.data?.[0];

    if (!category) {
      console.error("Category not found in backend:", categoryId);
      return null;
    }

    return category;
  };

  const updateCategorySubcategories = async (categoryId, subcategoryIds) => {
    if (categoryId === "dietery" && subcategoryIds.length === 0) return;

    const category = await fetchCategoryById(categoryId);
    if (!category) return;

    await axios.post(
      `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
      {
        id: categoryId,
        client_id: clientId,
        name: category.name,
        description: category.description || "",
        sub_categories: [...new Set(subcategoryIds)],
        overwrite_subcategories: true, // ✅ ONLY THIS
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
  };

  const updateSlugsRecursively = async (categoryId) => {
    const slug = generateHierarchicalSlug(categoryId, categories);

    const category = await fetchCategoryById(categoryId);
    if (!category) return;

    await axios.post(
      `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
      {
        id: categoryId,
        client_id: clientId,
        name: category.name,
        description: category.description || "",
        slug,
        overwrite_subcategories: false,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const findNode = (nodes) => {
      for (const n of nodes) {
        if (n.id === categoryId) return n;
        if (n.children) {
          const found = findNode(n.children);
          if (found) return found;
        }
      }
      return null;
    };

    const node = findNode(categories);
    for (const child of node?.children || []) {
      await updateSlugsRecursively(child.id);
    }
  };

  const findParentIdFromTree = (nodes, childId, parentId = null) => {
    for (const node of nodes) {
      if (node.id === childId) return parentId;
      if (node.children?.length) {
        const found = findParentIdFromTree(node.children, childId, node.id);
        if (found) return found;
      }
    }
    return null;
  };

  const handleCategoryReorder = async (draggedCat, targetCat, position) => {
    const draggedParentId = findParentIdFromTree(categories, draggedCat.id);
    const targetParentId =
      position === "inside"
        ? targetCat.id
        : findParentIdFromTree(categories, targetCat.id);
    if (!draggedParentId || !targetParentId) return;
    const getChildrenIds = (parentId) => {
      const findNode = (nodes) => {
        for (const n of nodes) {
          if (n.id === parentId) return n;
          if (n.children) {
            const found = findNode(n.children);
            if (found) return found;
          }
        }
        return null;
      };
      return findNode(categories)?.children?.map(c => c.id) || [];
    };
    const isSameParent = draggedParentId === targetParentId;
    // Get original lists BEFORE any mutation
    let oldList = getChildrenIds(draggedParentId);
    let newList = isSameParent ? [...oldList] : getChildrenIds(targetParentId);
    if (position === "inside") {
      oldList = oldList.filter(id => id !== draggedCat.id);
      const insideList = getChildrenIds(targetCat.id);
      insideList.push(draggedCat.id);
      await updateCategorySubcategories(draggedParentId, oldList);
      await updateCategorySubcategories(targetCat.id, insideList);
      onCategoriesUpdate?.();
      return;
    }
    // Find target's index BEFORE removing the dragged item
    const targetIndex = newList.indexOf(targetCat.id);
    // Remove dragged from both
    oldList = oldList.filter(id => id !== draggedCat.id);
    newList = newList.filter(id => id !== draggedCat.id);
    // Re-find target after removal (target itself didn't move)
    const adjustedTargetIndex = newList.indexOf(targetCat.id);
    // Calculate insert position
    let insertIndex =
      position === "above"
        ? adjustedTargetIndex
        : adjustedTargetIndex + 1;
    // Clamp — this is what fixes dragging to very top (0) or very bottom (length)
    insertIndex = Math.max(0, Math.min(insertIndex, newList.length));
    newList.splice(insertIndex, 0, draggedCat.id);
    if (isSameParent) {
      // Same parent — only one update needed with the reordered list
      await updateCategorySubcategories(draggedParentId, newList);
    } else {
      await updateCategorySubcategories(draggedParentId, oldList);
      await updateCategorySubcategories(targetParentId, newList);
    }
    onCategoriesUpdate?.();
  };

  // const generateCategoryIdFromName = (name) => {
  //   const now = new Date();
  //   const day = String(now.getDate()).padStart(2, "0");
  //   const month = String(now.getMonth() + 1).padStart(2, "0");
  //   const minutes = String(now.getMinutes()).padStart(2, "0");
  //   return `${name.trim().replace(/\s+/g, "_")}_${day}_${month}_${minutes}`;
  // };

  const findCategoryByName = (items, targetName) => {
    if (!Array.isArray(items) || !targetName) return null;
    const stack = items.map(item => ({ node: item, path: [item.name] }));
    while (stack.length) {
      const { node, path } = stack.pop();
      if (node && node.name && node.name.toLowerCase() === targetName.toLowerCase()) {
        return path;
      }
      if (node.children && node.children.length > 0) {
        node.children.forEach(child => stack.push({ node: child, path: [...path, child.name] }));
      }
    }
    return null;
  };

  const normalizeSlugPart = (name) => {
    return name
      ?.trim()
      .replace(/\s+/g, "_")
      .replace(/[^a-zA-Z0-9_]/g, "");
  };

  const generateHierarchicalSlug = (categoryId, categories) => {
    const categoryMap = {};
    const parentMap = buildLocalParentMap(categories);

    const buildMap = (nodes) => {
      nodes.forEach(cat => {
        categoryMap[cat.id] = cat;
        if (cat.children?.length) buildMap(cat.children);
      });
    };
    buildMap(categories);

    const path = [];
    let currentId = categoryId;
    const visited = new Set();

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const cat = categoryMap[currentId];
      if (!cat) break;

      path.unshift(
        cat.name
          .trim()
          .replace(/\s+/g, "_")
          .replace(/[^a-zA-Z0-9_]/g, "")
      );

      currentId = parentMap[currentId];
    }

    return "_" + path.join("_");
  };

  const toggleCategory = (categoryId) => {
    setExpandedCategories(prev =>
      prev.includes(categoryId)
        ? prev.filter(id => id !== categoryId)
        : [...prev, categoryId]
    );
  };

  const handleEdit = (category) => {
    if (category.isVirtualRoot) {
      return;
    }
    setEditingCategory(category);
    setEditName(category.name);
    setEditDescription(category.description || "");
    setEditNewSubcategoryName("");
    setShowEditModal(true);
  };

  const handleDelete = (category) => {
    if (category.isVirtualRoot) {
      return;
    }
    setDeleteTarget(category);
    setShowDeleteModal(true);
  };

  // Add the missing callback handlers
  const handleNewCategoryNameChange = useCallback((e) => {
    setNewCategoryName(e.target.value);
  }, []);

  const handleNewCategoryDescriptionChange = useCallback((e) => {
    setNewCategoryDescription(e.target.value);
  }, []);

  const handleEditNameChange = useCallback((e) => {
    setEditName(e.target.value);
  }, []);

  const handleEditDescriptionChange = useCallback((e) => {
    setEditDescription(e.target.value);
  }, []);

  const handleEditNewSubcategoryNameChange = useCallback((e) => {
    setEditNewSubcategoryName(e.target.value);
  }, []);

  const closeAddModal = useCallback(() => {
    setShowAddModal(false);
    setNewCategoryName("");
    setNewCategoryDescription("");
  }, []);

  const closeEditModal = useCallback(() => {
    setShowEditModal(false);
    setEditingCategory(null);
  }, []);

  const closeDeleteModal = useCallback(() => {
    setShowDeleteModal(false);
    setDeleteTarget(null);
  }, []);

  // ── Shared slug helper (place above both handlers) ──────────────────────────
  const buildSlugFromParentChain = async (newCatName, startParentId) => {
    const parentChain = [];
    let currentId = startParentId;
    const visited = new Set();

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      try {
        const cat = await fetchCategoryById(currentId);
        if (!cat) break;

        parentChain.unshift(
          (cat.name || "").trim().replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "")
        );

        // Use local tree to find next parent (API doesn't return parentId)
        const parentFromTree = findParentIdFromTree(categories, currentId);
        currentId = parentFromTree || null;

      } catch {
        break;
      }
    }

    parentChain.push(
      (newCatName || "").trim().replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "")
    );

    return "_" + parentChain.join("_");
  };

  // ── handleAddCategory ────────────────────────────────────────────────────────
  const handleAddCategory = async () => {
    if (!newCategoryName.trim()) return;

    let userId = "system";
    try {
      userId = jwtDecode(token)?.user_id || userId;
    } catch { }

    // Find root node
    const rootNode = categories.find(
      cat =>
        String(cat.id).toLowerCase() === String(menuConfig.root).toLowerCase() ||
        String(cat.name).toLowerCase() === String(menuConfig.root).toLowerCase()
    );

    // Always attach directly under root — not under root's first child
    const parentId = rootNode?.id || menuConfig.root;
    const parentName = rootNode?.name || menuConfig.root;

    // Generate ID using root's name as parent
    const newId = generateCategoryId(newCategoryName, parentName,flattenAllCategories(categories),parentId);

    try {
      // 1️⃣ Create the new category
      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/create_category`,
        {
          id: newId,
          client_id: clientId,
          name: newCategoryName.trim(),
          description: newCategoryDescription.trim(),
          sub_categories: [],
          created_by: userId,
          updated_by: userId,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // 2️⃣ Attach directly under root
      const parent = await fetchCategoryById(parentId);
      const existingSubs = parent?.subCategories?.map(c => c.id) || [];

      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
        {
          id: parentId,
          client_id: clientId,
          name: parent.name,
          description: parent.description || "",
          sub_categories: [...new Set([...existingSubs, newId])],
          overwrite_subcategories: true,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      // 3️⃣ Build slug from root down
      const slug = await buildSlugFromParentChain(newCategoryName, parentId);

      // 4️⃣ Save slug on new category
      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
        {
          id: newId,
          client_id: clientId,
          name: newCategoryName.trim(),
          description: newCategoryDescription.trim(),
          slug,
          overwrite_subcategories: false,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      closeAddModal();
      onCategoriesUpdate?.();

    } catch (err) {
      console.error(err);
    }
  };

  // ── handleEditCategory ───────────────────────────────────────────────────────
  const handleEditCategory = async () => {
    if (!editingCategory) return;

    let userId = "system";
    try {
      userId = jwtDecode(token)?.user_id || userId;
    } catch { }

    try {
      let finalSubs = editingCategory.children?.map(c => c.id) || [];

      if (editNewSubcategoryName.trim()) {
        const newSubId = generateCategoryId(
          editNewSubcategoryName,
          editingCategory.name,
          flattenAllCategories(categories), editingCategory.id
        );
        await axios.post(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/create_category`,
          {
            id: newSubId,
            client_id: clientId,
            name: editNewSubcategoryName.trim(),
            description: "",
            sub_categories: [],
            created_by: userId,
            updated_by: userId,
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );

        const subSlug = await buildSlugFromParentChain(
          editNewSubcategoryName,
          editingCategory.id
        );

        await axios.post(
          `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
          {
            id: newSubId,
            client_id: clientId,
            name: editNewSubcategoryName.trim(),
            description: "",
            slug: subSlug,
            overwrite_subcategories: false,
          },
          { headers: { Authorization: `Bearer ${token}` } }
        );

        finalSubs.push(newSubId);
      }

      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
        {
          id: editingCategory.id,
          client_id: clientId,
          name: editName.trim(),
          description: editDescription.trim(),
          sub_categories: finalSubs,
          overwrite_subcategories: true,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      await updateSlugsRecursively(editingCategory.id);

      closeEditModal();
      onCategoriesUpdate?.();

    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteCategory = async () => {
    if (!deleteTarget) return;
  
    try {
      // 1. Find parent category id
      const parentId = findParentIdFromTree(categories, deleteTarget.id);
  
      if (!parentId) {
        alert("Cannot delete root category");
        return;
      }
  
      // 2. Fetch all menu items
      const menuRes = await axios.get(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/read`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
  
      const allItems = menuRes.data?.data || [];
  
      // 3. Find items inside deleting category
      const itemsToMove = allItems.filter(
        item => item.category_id === deleteTarget.id
      );
  
      // 4. Move items to parent category
      await Promise.all(
        itemsToMove.map(item =>
          axios.post(
            `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update`,
            {
              ...item,
              category_id: parentId,
              client_id: clientId,
            },
            {
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
              },
            }
          )
        )
      );
  
      // 5. Move child categories also to parent
      const parentCategory = await fetchCategoryById(parentId);
  
      const existingSubs =
        parentCategory?.subCategories?.map(c => c.id) || [];
  
      const childIds =
        deleteTarget.children?.map(c => c.id) || [];
  
      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/update_category`,
        {
          id: parentId,
          client_id: clientId,
          name: parentCategory.name,
          description: parentCategory.description || "",
          sub_categories: [
            ...new Set([
              ...existingSubs.filter(id => id !== deleteTarget.id),
              ...childIds,
            ]),
          ],
          overwrite_subcategories: true,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
  
      // 6. Delete category
      await axios.post(
        `${import.meta.env.VITE_API_INVENTORY_SERVICE_URL}/${clientId}/menu/delete_category`,
        { id: deleteTarget.id },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }
      );
  
      closeDeleteModal();
  
      if (onCategoriesUpdate) {
        onCategoriesUpdate();
      }
  
    } catch (err) {
      console.error("Delete error:", err.response?.data || err);
    }
  };

  const flattenAllCategories = (cats) => {
    let flat = [];
    const traverse = (items) => {
      items.forEach(cat => {
        const hasChildren = cat.children && cat.children.length > 0;
        flat.push({
          ...cat,
          count: hasChildren ? cat.children.length : 0,
          showCount: hasChildren
        });
        if (hasChildren) {
          traverse(cat.children);
        }
      });
    };
    traverse(cats);
    return flat;
  };

  const renderMobileCategories = (items) => {
    const flatCategories = flattenAllCategories(items);

    return flatCategories.map((category) => {
      const isSelected = selectedCategoryId === category.id;
      const canEdit = !category.isVirtualRoot;
      const showActions = isSelected && canEdit;

      return (
        <div
          key={category.id || category.name}
          className={`
            flex items-stretch flex-shrink-0
            h-9 overflow-hidden
            rounded-badge shadow-button
            transition-colors
            ${isSelected
              ? 'bg-brand text-text-white shadow-seg-active'
              : 'bg-surface border border-brand-line text-ink-soft'
            }
          `}
        >
          <button
            type="button"
            onClick={() => onSelectCategory(category.id)}
            className={`
              flex items-center justify-between gap-2
              px-3 min-w-[96px] max-w-[160px]
              font-semibold text-ui whitespace-nowrap
              transition-colors
              ${isSelected ? '' : 'hover:bg-brand-light'}
            `}
          >
            <span className="truncate">{category.name}</span>
            {category.showCount && (
              <span className={`text-micro px-2 py-0.5 rounded-badge font-bold
                ${isSelected ? 'bg-white text-brand-dark' : 'bg-brand-light text-brand-dark'}`}>
                {category.count}
              </span>
            )}
          </button>

          {showActions && (
            <div className="flex items-stretch border-l border-white/25">
              <button
                type="button"
                onClick={() => handleEdit(category)}
                className="grid place-items-center w-9 hover:bg-white/15 active:bg-white/25 transition-colors"
                aria-label={`Edit ${category.name}`}
              >
                <Edit size={14} />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(category)}
                className="grid place-items-center w-9 border-l border-white/25 hover:bg-white/15 active:bg-white/25 transition-colors"
                aria-label={`Delete ${category.name}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}
        </div>
      );
    });
  };

  const handleReorderByIndex = async (category, newIndex) => {
    const parentId = findParentIdFromTree(categories, category.id);
    if (!parentId) return;

    // 🔥 IMPORTANT: use LOCAL TREE (not API)
    const getChildrenIds = (parentId) => {
      const findNode = (nodes) => {
        for (const n of nodes) {
          if (n.id === parentId) return n;
          if (n.children) {
            const found = findNode(n.children);
            if (found) return found;
          }
        }
        return null;
      };
      return findNode(categories)?.children?.map(c => c.id) || [];
    };

    let list = getChildrenIds(parentId);

    // Remove current
    list = list.filter(id => id !== category.id);

    // Convert 1-based → 0-based
    const index = Math.max(0, newIndex - 1);

    // Clamp
    const finalIndex = Math.min(index, list.length);

    // Insert
    list.splice(finalIndex, 0, category.id);

    await updateCategorySubcategories(parentId, list);

    onCategoriesUpdate?.();
  };
  const renderTree = (items, level = 0) =>
    items.map((category, index) => {
      const hasChildren = category.children?.length > 0;
      const isDragging = draggedItem?.id === category.id;
      const isDragOver = dragOverItem?.id === category.id;

      return (
        <div key={category.id} className="space-y-1">
          <MenuTreeNode
            category={category}
            level={level}
            hasChildren={hasChildren}
            isLast={index === items.length - 1}
            isExpanded={expandedCategories.includes(category.id)}
            isSelected={selectedCategoryId === category.id}
            onSelect={() => onSelectCategory(category.id)}
            onToggle={() => toggleCategory(category.id)}
            onEdit={handleEdit}
            onDelete={handleDelete}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onDragEnd={handleDragEnd}
            isDragging={isDragging}
            dragOverPosition={isDragOver ? dragOverPosition : null}
            onReorderByIndex={handleReorderByIndex}
          />

          {hasChildren && expandedCategories.includes(category.id) && (
            <div className="mt-1">
              {renderTree(category.children, level + 1)}
            </div>
          )}
        </div>
      );
    });

  const label = "block mb-1 text-micro font-bold uppercase tracking-wide text-ink-muted";
  const field =
    "w-full h-control px-item rounded-button-sm border border-brand-line bg-surface text-ui text-ink " +
    "outline-none placeholder:text-ink-faint transition-colors " +
    "focus:border-brand-ring focus:shadow-focus-ring";
  const area =
    "w-full px-item py-2 rounded-button-sm border border-brand-line bg-surface text-ui text-ink " +
    "outline-none placeholder:text-ink-faint transition-colors resize-none " +
    "focus:border-brand-ring focus:shadow-focus-ring";
 

    const [drawerOpen, setDrawerOpen] = useState(false);

// close the drawer after a category is picked
useEffect(() => {
  setDrawerOpen(false);
}, [selectedCategoryId]);

const categoryPanelHeader = (onClose) => (
  <div className="flex items-center justify-between mb-item pb-item-sm border-b border-line-divider">
    <h3 className="text-panel-title text-brand-dark">Categories</h3>
    <div className="flex items-center gap-2">
      <button
        onClick={() => setShowAddModal(true)}
        className="ui-btn ui-btn-add !h-7 !w-7 !px-0"
        title="Add new category"
      >
        <Plus size={16} />
      </button>
      {onClose && (
        <button
          onClick={onClose}
          aria-label="Close categories"
          className="grid place-items-center h-7 w-7 shrink-0 rounded-button-sm border border-brand-line bg-surface text-ink-muted hover:bg-brand-soft hover:text-brand-dark transition-colors"
        >
          <X size={16} />
        </button>
      )}
    </div>
  </div>
);

const categoryPanelTree = (
  <div className="space-y-1.5">
    {categories && categories.length > 0 ? (
      renderTree(displayCategories)
    ) : (
      <div className="px-3 py-8 text-center text-ink-muted text-ui">
        No categories available
      </div>
    )}
  </div>
);

  return (
    <>
      {/* Desktop: sidebar panel */}
      <div className="hidden lg:block ui-panel !mb-0 h-[88.5vh] overflow-auto">
        {categoryPanelHeader()}
        {categoryPanelTree}
      </div>

      {/* Mobile: trigger bar */}
      <div className="lg:hidden mb-2">
        <button
          onClick={() => setDrawerOpen(true)}
          className="ui-panel !mb-0 w-full flex items-center justify-between gap-3 !py-2.5 text-left"
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
        >
          <span className="inline-flex items-center gap-2 text-panel-title text-brand-dark">
            <Menu size={18} />
            Categories
          </span>
          <ChevronRight size={18} className="text-ink-muted" />
        </button>
      </div>

      {/* Mobile: slide-in drawer */}
      {createPortal(
        <div className={`lg:hidden fixed inset-0 z-[9998] ${drawerOpen ? "" : "pointer-events-none"}`}>
          <div
            onClick={() => setDrawerOpen(false)}
            className={`absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${drawerOpen ? "opacity-100" : "opacity-0"}`}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Categories"
            className={`absolute left-0 top-0 h-full w-[85%] max-w-sm bg-surface border-r border-line flex flex-col p-3 transition-transform duration-300 ease-out ${drawerOpen ? "translate-x-0 shadow-modal-lg" : "-translate-x-full"}`}
          >
            {categoryPanelHeader(() => setDrawerOpen(false))}
            <div className="flex-1 overflow-y-auto">
              {categoryPanelTree}
            </div>
          </aside>
        </div>,
        document.body
      )}
 
      {/* Add Modal */}
      {showAddModal && createPortal(
        <div className="ui-backdrop font-sans !z-[9999]">
          <div className="flex flex-col w-full max-w-modal max-h-[calc(100dvh-1.5rem)] overflow-hidden bg-surface border border-line border-t-panel border-t-line-panel rounded-modal-lg shadow-modal-lg text-ink animate-scale-in" role="dialog" aria-modal="true" aria-label="Add new category">
            <div className="flex items-center justify-between gap-item px-modal py-item bg-brand-light border-b border-brand-line shrink-0">
              <h3 className="text-panel-title text-brand-dark">Add New Category</h3>
              <button onClick={closeAddModal} aria-label="Close" className="grid place-items-center h-7 w-7 shrink-0 rounded-button-sm border border-brand-line bg-surface text-ink-muted hover:bg-brand-soft hover:text-brand-dark transition-colors">
                <X size={16} />
              </button>
            </div>
 
            <div className="flex-1 overflow-y-auto px-modal py-card space-y-4">
              <div>
                <label className={label}>
                  Category Name *
                </label>
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={handleNewCategoryNameChange}
                  placeholder="Enter category name"
                  className={field}
                  autoFocus
                />
              </div>
 
              <div>
                <label className={label}>
                  Description (optional)
                </label>
                <textarea
                  value={newCategoryDescription}
                  onChange={handleNewCategoryDescriptionChange}
                  placeholder="Enter description"
                  className={area}
                  rows="3"
                />
              </div>
            </div>
 
            <div className="flex flex-wrap justify-end gap-item-sm px-modal py-item bg-canvas border-t border-line shrink-0">
              <button
                onClick={closeAddModal}
                className="ui-btn"
              >
                Cancel
              </button>
              <button
                onClick={handleAddCategory}
                className="ui-btn ui-btn-add"
              >
                Add Category
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
 
      {/* Edit Modal */}
      {showEditModal && editingCategory && createPortal(
        <div className="ui-backdrop font-sans !z-[9999]">
          <div className="flex flex-col w-full max-w-modal max-h-[calc(100dvh-1.5rem)] overflow-hidden bg-surface border border-line border-t-panel border-t-line-panel rounded-modal-lg shadow-modal-lg text-ink animate-scale-in" role="dialog" aria-modal="true" aria-label="Edit category">
            <div className="flex items-center justify-between gap-item px-modal py-item bg-brand-light border-b border-brand-line shrink-0">
              <h3 className="text-panel-title text-brand-dark">Edit Category</h3>
              <button onClick={closeEditModal} aria-label="Close" className="grid place-items-center h-7 w-7 shrink-0 rounded-button-sm border border-brand-line bg-surface text-ink-muted hover:bg-brand-soft hover:text-brand-dark transition-colors">
                <X size={16} />
              </button>
            </div>
 
            <div className="flex-1 overflow-y-auto px-modal py-card space-y-4">
              <div>
                <label className={label}>
                  Category Name *
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={handleEditNameChange}
                  placeholder="Enter category name"
                  className={field}
                />
              </div>
 
              <div>
                <label className={label}>
                  Description
                </label>
                <textarea
                  value={editDescription}
                  onChange={handleEditDescriptionChange}
                  placeholder="Enter description"
                  className={area}
                  rows="3"
                />
              </div>
 
              <div>
                <label className={label}>
                  Add New Subcategory (optional)
                </label>
                <input
                  type="text"
                  value={editNewSubcategoryName}
                  onChange={handleEditNewSubcategoryNameChange}
                  placeholder="New subcategory name"
                  className={field}
                />
              </div>
            </div>
 
            <div className="flex flex-wrap justify-end gap-item-sm px-modal py-item bg-canvas border-t border-line shrink-0">
              <button
                onClick={closeEditModal}
                className="ui-btn"
              >
                Cancel
              </button>
              <button
                onClick={handleEditCategory}
                className="ui-btn ui-btn-add"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
 
      {/* Delete Modal */}
      {showDeleteModal && deleteTarget && createPortal(
        <div className="ui-backdrop font-sans !z-[9999]">
          <div className="flex flex-col w-full max-w-modal max-h-[calc(100dvh-1.5rem)] overflow-hidden bg-surface border border-line border-t-panel border-t-line-panel rounded-modal-lg shadow-modal-lg text-ink animate-scale-in" role="dialog" aria-modal="true" aria-label="Confirm delete">
            <div className="flex items-center justify-between gap-item px-modal py-item bg-brand-light border-b border-brand-line shrink-0">
              <h3 className="text-panel-title text-brand-dark">Confirm Delete</h3>
            </div>
            <div className="px-modal py-card">
              <p className="text-ui text-ink-muted">
                Are you sure you want to delete <strong className="text-brand-dark">{deleteTarget?.name}</strong>?
                This action cannot be undone.
              </p>
            </div>
 
            <div className="flex flex-wrap justify-end gap-item-sm px-modal py-item bg-canvas border-t border-line shrink-0">
              <button
                onClick={closeDeleteModal}
                className="ui-btn"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteCategory}
                className="ui-btn ui-btn-danger"
              >
                Delete
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default MenuCategoryTree;